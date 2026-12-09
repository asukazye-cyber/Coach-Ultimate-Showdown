import { useMemo, useState } from 'react';
import { BattleViewPanel } from './BattleView';
import { viewFromLog } from './view-model';
// Log real do servidor Showdown oficial (local), versionado no repositório.
import sampleLog from '../../../fixtures/live-local/battle-gen9randombattle-2.log?raw';

export function App() {
  const [text, setText] = useState<string>(sampleLog);
  const view = useMemo(() => viewFromLog(text), [text]);
  return (
    <main>
      <header>
        <h1>Coach — Live (somente leitura)</h1>
        <p>
          Cole um log de protocolo do Pokémon Showdown. A origem de cada campo é exibida.
          Nenhuma ação é enviada ao servidor.
        </p>
        <label>
          Log de protocolo
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} spellCheck={false} />
        </label>
        <button type="button" onClick={() => setText(sampleLog)}>
          Carregar exemplo real
        </button>
      </header>
      <BattleViewPanel view={view} />
    </main>
  );
}
