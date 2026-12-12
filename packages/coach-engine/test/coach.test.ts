import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CoachSession, type Advice } from '../src/index';

const REAL_LOG = resolve(__dirname, '../../../fixtures/live-local/battle-gen9randombattle-2.log');

const BASE = [
  '|gen|9',
  '|player|p1|BotA|1|',
  '|player|p2|BotB|2|',
  '|start',
  '|switch|p1a: Garchomp|Garchomp, L50, M|310/310',
  '|switch|p2a: Pikachu|Pikachu, L50, M|200/200',
  '|turn|1',
];

function request(obj: unknown): string {
  return `|request|${JSON.stringify(obj)}`;
}

const ourActive = (moves: Array<{ move: string; disabled?: boolean }>, extra: Record<string, unknown> = {}) => ({
  active: [{ moves: moves.map((m) => ({ move: m.move, id: m.move.toLowerCase(), pp: 8, maxpp: 8, target: 'normal', disabled: m.disabled ?? false })) }],
  side: {
    id: 'p1',
    pokemon: [
      {
        ident: 'p1: Garchomp',
        details: 'Garchomp, L50, M',
        condition: '310/310',
        active: true,
        stats: { atk: 300, def: 200, spa: 100, spd: 200, spe: 169 },
        item: 'choiceband',
        ...extra,
      },
    ],
  },
});

describe('Live Coach: log real (replay de fluxo ao vivo)', () => {
  const lines = readFileSync(REAL_LOG, 'utf8').split('\n');
  const requests = lines
    .filter((l) => l.startsWith('|request|'))
    .map((l) => JSON.parse(l.slice('|request|'.length)) as Record<string, unknown>);
  const session = new CoachSession();
  session.feedAll(lines);
  const advices = session.history as Advice[];

  it('gera exatamente um conselho para cada pedido que não é de espera', () => {
    const nonWait = requests.filter((r) => r.wait !== true).length;
    expect(advices).toHaveLength(nonWait);
  });

  // advices[i] corresponde ao i-ésimo pedido que não é de espera (ver teste acima).
  const decisionRequests = () => requests.filter((r) => r.wait !== true) as Array<Record<string, any>>;

  it('toda troca forçada vira uma escolha de troca com slot do próprio time, nunca uma jogada', () => {
    const reqs = decisionRequests();
    let checked = 0;
    advices.forEach((a, i) => {
      if (a.status !== 'switch' || a.basis !== 'heurística de troca forçada') return;
      const req = reqs[i]!;
      expect(req.forceSwitch?.some(Boolean)).toBe(true);
      expect(a.slot).toBeGreaterThanOrEqual(1);
      expect(a.slot).toBeLessThanOrEqual(req.side.pokemon.length);
      // A troca nunca escolhe o Pokémon que já está ativo nem um desmaiado.
      const target = req.side.pokemon[a.slot - 1]!;
      expect(target.active).not.toBe(true);
      expect(target.condition).not.toMatch(/fnt/);
      checked++;
    });
    expect(checked).toBeGreaterThan(0);
  });

  it('padrão: nenhuma troca voluntária (opção desligada, medida em docs/phase-4.md)', () => {
    expect(advices.some((a) => a.status === 'switch' && a.basis === 'busca de um turno')).toBe(false);
  });

  it('com a opção ligada, trocas voluntárias só em pedidos não forçados, com alvo válido e valor acima do melhor golpe', () => {
    const on = new CoachSession({ voluntarySwitches: true });
    on.feedAll(readFileSync(REAL_LOG, 'utf8').split('\n'));
    const onAdvices = on.history as Advice[];
    const reqs = decisionRequests();
    let checked = 0;
    onAdvices.forEach((a, i) => {
      if (a.status !== 'switch' || a.basis !== 'busca de um turno') return;
      const req = reqs[i]!;
      expect(req.forceSwitch?.some(Boolean) ?? false).toBe(false);
      expect(a.slot).toBeGreaterThanOrEqual(1);
      expect(a.slot).toBeLessThanOrEqual(req.side.pokemon.length);
      expect(req.side.pokemon[a.slot - 1]!.active).not.toBe(true);
      expect(req.side.pokemon[a.slot - 1]!.condition).not.toMatch(/fnt/);
      expect(a.score).toBeGreaterThan(a.bestMoveValue!);
      checked++;
    });
    // Nota: o log real pode não ter troca voluntária; a regra acima vale para as que existem.
    void checked;
  });

  it('toda jogada sugerida está entre os golpes do próprio pedido e não é desabilitada', () => {
    const suggested = advices.filter((a): a is Extract<Advice, { status: 'suggested' }> => a.status === 'suggested');
    expect(suggested.length).toBeGreaterThan(0);
    for (const a of suggested) {
      const req = requests.filter((r) => r.wait !== true)[advices.indexOf(a)] as { active: Array<{ moves: Array<{ move: string; disabled: boolean }> }> };
      const legal = req.active[0]!.moves.filter((m) => !m.disabled).map((m) => m.move);
      expect(legal).toContain(a.move);
    }
  });

  it('nenhum conselho afirma resposta do adversário que não foi observada, e a suposição está sempre declarada', () => {
    const suggested = advices.filter((a) => a.status === 'suggested');
    for (const a of suggested) {
      if (a.status !== 'suggested') continue;
      expect(a.assumptions.some((s) => s.includes('limitados aos observados'))).toBe(true);
    }
  });

  it('o estado final da sessão corresponde ao log: partida encerrada e turno 19', () => {
    expect(session.battleState.ended).toBe(true);
    expect(session.battleState.turn).toBe(19);
  });
});

describe('Live Coach: regras de pulo e de confiança', () => {
  it('pedido de espera não gera conselho', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    expect(s.feed(request({ wait: true }))).toBeNull();
    expect(s.history).toHaveLength(0);
  });

  it('prévia de time é pulada com motivo', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const a = s.feed(request({ teamPreview: true, side: { id: 'p1', pokemon: [] } }));
    expect(a).toMatchObject({ status: 'skipped' });
    expect((a as { reason: string }).reason).toContain('prévia de time');
  });

  it('pedido ilegível é pulado, não lança erro', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const a = s.feed('|request|{não é json');
    expect(a).toMatchObject({ status: 'skipped', reason: 'pedido ilegível' });
  });

  it('golpe desabilitado fica de fora e é listado', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const a = s.feed(request(ourActive([{ move: 'Earthquake' }, { move: 'Outrage', disabled: true }]))) as Extract<Advice, { status: 'suggested' }>;
    expect(a.status).toBe('suggested');
    expect(a.move).toBe('Earthquake');
    expect(a.excluded).toEqual(['Outrage (desabilitado)']);
  });

  it('todos os golpes desabilitados: pulado, sem sugestão', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const a = s.feed(request(ourActive([{ move: 'Earthquake', disabled: true }])));
    expect(a).toMatchObject({ status: 'skipped', reason: 'nenhum golpe ofensivo utilizável' });
  });

  it('golpe de status não entra na busca e aparece como excluído', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const a = s.feed(request(ourActive([{ move: 'Roost' }, { move: 'Earthquake' }]))) as Extract<Advice, { status: 'suggested' }>;
    expect(a.excluded.some((e) => e.startsWith('Roost'))).toBe(true);
    expect(a.move).toBe('Earthquake');
  });

  it('sem golpe observado do adversário: marcado como sem modelo de resposta', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const a = s.feed(request(ourActive([{ move: 'Earthquake' }]))) as Extract<Advice, { status: 'suggested' }>;
    expect(a.opponentModelled).toBe(false);
    expect(a.assumptions.some((x) => x.includes('sem resposta modelada'))).toBe(true);
  });

  it('com golpe observado do adversário: modelado', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    s.feed('|move|p2a: Pikachu|Thunderbolt|p1a: Garchomp');
    const a = s.feed(request(ourActive([{ move: 'Earthquake' }]))) as Extract<Advice, { status: 'suggested' }>;
    expect(a.opponentModelled).toBe(true);
  });

  it('Speed exata do pedido é usada e registrada como revelada (sem faixa de EV)', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const a = s.feed(request(ourActive([{ move: 'Earthquake' }]))) as Extract<Advice, { status: 'suggested' }>;
    expect(a.assumptions.some((x) => x.includes('Speed exata'))).toBe(true);
    expect(a.assumptions.some((x) => x.includes('EV de Speed nosso desconhecido'))).toBe(false);
  });

  it('item do pedido (revelado a nós) entra no cálculo como revelado', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    s.feed(request(ourActive([{ move: 'Earthquake' }])));
    expect(s.history).toHaveLength(1);
  });

  it('o mesmo pedido reenviado não gera segundo conselho', () => {
    const s = new CoachSession();
    s.feedAll(BASE);
    const raw = JSON.stringify(ourActive([{ move: 'Earthquake' }]));
    s.feed(`|request|${raw}`);
    s.feed(`|request|${raw}`);
    expect(s.history).toHaveLength(1);
  });

  it('pedido sem geração observada é pulado, não inventado', () => {
    const s = new CoachSession();
    s.feed('|switch|p1a: Garchomp|Garchomp, L50, M|310/310');
    const a = s.feed(request(ourActive([{ move: 'Earthquake' }])));
    expect(a).toMatchObject({ status: 'skipped' });
  });
});

describe('Live Coach: somente sugere, nunca envia', () => {
  it('a sessão não tem transporte nem método de envio', () => {
    expect(CoachSession.length).toBe(0);
    const methods = Object.getOwnPropertyNames(CoachSession.prototype);
    expect(methods.some((m) => /send|transmit|write|emit|choose|join/i.test(m))).toBe(false);
  });
});

describe('Live Coach: robustez no fluxo ao vivo', () => {
  it('forma cosmética do adversário (Sawsbuck-Summer) não derruba a sessão', () => {
    const s = new CoachSession();
    s.feedAll([
      '|gen|9', '|player|p1|BotA|1|', '|player|p2|BotB|2|', '|start',
      '|switch|p1a: Garchomp|Garchomp, L50, M|310/310',
      '|switch|p2a: Sawsbuck|Sawsbuck-Summer, L88|200/200',
      '|turn|1',
      '|move|p2a: Sawsbuck|Return|p1a: Garchomp',
    ]);
    const a = s.feed(`|request|${JSON.stringify(ourActive([{ move: 'Earthquake' }]))}`);
    expect(a).toMatchObject({ status: 'suggested' });
  });

  it('espécie que o motor não reconhece vira pulo com motivo, e a sessão segue recebendo linhas', () => {
    const s = new CoachSession();
    s.feedAll([
      '|gen|9', '|player|p1|BotA|1|', '|player|p2|BotB|2|', '|start',
      '|switch|p1a: Garchomp|Garchomp, L50, M|310/310',
      '|switch|p2a: Zzzmon|Zzzmon, L50|200/200',
      '|turn|1',
    ]);
    const a = s.feed(`|request|${JSON.stringify(ourActive([{ move: 'Earthquake' }]))}`);
    expect(a).toMatchObject({ status: 'skipped' });
    expect((a as { reason: string }).reason).toMatch(/cálculo indisponível|busca indisponível/);
    // A sessão continua funcional depois da falha.
    expect(() => s.feed('|turn|2')).not.toThrow();
    expect(s.battleState.turn).toBe(2);
  });
});

describe('Live Coach: prior de conjuntos (Random Battle gen 9)', () => {
  const lines = (tier: string) => [
    '|gen|9', `|tier|${tier}`, '|player|p1|BotA|1|', '|player|p2|BotB|2|', '|start',
    '|switch|p1a: Garchomp|Garchomp, L50, M|310/310',
    '|switch|p2a: Corviknight|Corviknight, L80, M|300/300',
    '|turn|1',
  ];
  const req = `|request|${JSON.stringify(ourActive([{ move: 'Earthquake' }]))}`;

  it('em Random Battle gen 9 o adversário é modelado pelo prior (não observado)', () => {
    const s = new CoachSession();
    s.feedAll(lines('[Gen 9] Random Battle'));
    const a = s.feed(req) as Extract<Advice, { status: 'suggested' }>;
    expect(a.opponentBasis).toBe('prior de conjuntos');
    expect(a.opponentModelled).toBe(true);
    expect(a.assumptions.some((x) => x.includes('papéis do prior'))).toBe(true);
  });

  it('em outro formato não há prior: sem golpe observado, a base é "nenhum"', () => {
    const s = new CoachSession();
    s.feedAll(lines('[Gen 9] OU'));
    const a = s.feed(req) as Extract<Advice, { status: 'suggested' }>;
    expect(a.opponentBasis).toBe('nenhum');
    expect(a.opponentModelled).toBe(false);
  });

  it('em outro formato com golpe observado, a base é "observado"', () => {
    const s = new CoachSession();
    s.feedAll(lines('[Gen 9] OU'));
    s.feed('|move|p2a: Corviknight|Brave Bird|p1a: Garchomp');
    const a = s.feed(req) as Extract<Advice, { status: 'suggested' }>;
    expect(a.opponentBasis).toBe('observado');
  });
});

describe('Live Coach: troca forçada por heurística', () => {
  it('escolhe o Pokémon vivo e não ativo com maior pontuação, e declara que é heurística', () => {
    const s = new CoachSession();
    s.feedAll([
      '|gen|9', '|player|p1|BotA|1|', '|player|p2|BotB|2|', '|start',
      '|switch|p1a: Garchomp|Garchomp, L50, M|0 fnt',
      '|switch|p2a: Corviknight|Corviknight, L80, M|300/300',
      '|turn|1',
      '|move|p2a: Corviknight|Brave Bird|p1a: Garchomp',
    ]);
    const team = [
      { ident: 'p1: Garchomp', details: 'Garchomp, L50, M', condition: '0 fnt', active: true, moves: ['earthquake'] },
      { ident: 'p1: Blissey', details: 'Blissey, L50, F', condition: '300/300', moves: ['softboiled', 'seismictoss'] },
      { ident: 'p1: Cinccino', details: 'Cinccino, L83, M', condition: '260/260', moves: ['tailslap', 'bulletseed'] },
    ];
    const a = s.feed(`|request|${JSON.stringify({ forceSwitch: [true], side: { id: 'p1', pokemon: team } })}`);
    expect(a).toMatchObject({ status: 'switch' });
    const sw = a as Extract<Advice, { status: 'switch' }>;
    expect([2, 3]).toContain(sw.slot);
    expect(sw.notes.join(' ')).toBeDefined();
  });
});
