'use client'

import { useState, type FormEvent } from 'react'
import { Check, FileCode2, FolderPlus, HelpCircle, Layers, LogIn, LogOut, Moon, Plus, Save, SlidersHorizontal, Sun, Table2, Trash2, UserCheck, UserX, X } from 'lucide-react'

export type Parameter = { id: string; name: string; values: string[] }
export type TestSet = { id: string; name: string; strength: number; parameters: string[]; tests: string[][]; loaded: boolean }
export type Model = { id: string; name: string; parameters: Parameter[]; sets: TestSet[] }

export type PairwiseViewState = {
  models: Model[]
  selectedName: string
  activeSetName: string
  user: string | null
  apiUnavailable: boolean
  loading: boolean
  message: string
  modal: boolean
  registering: boolean
  username: string
  email: string
  password: string
  newModelName: string
  newParameterName: string
  newSetName: string
  strength: number
  isGenerating: boolean
  workerActive: boolean
  generationProgress: string
  generationNotice: string
  model: Model
  activeSet: TestSet | null
  fileBusy: boolean
}

export type PairwiseViewActions = {
  retryApi: () => void
  useGuest: () => void
  logout: () => void
  openAuth: () => void
  closeAuth: () => void
  createModel: (event: FormEvent<HTMLFormElement>) => void
  selectModel: (name: string) => void
  loadSet: (name: string) => void
  deleteSet: (name: string) => void
  deleteModel: () => void
  renameModel: (name: string) => void
  changeStrength: (strength: number) => void
  changeNewSetName: (name: string) => void
  generateSet: () => void
  cancelGeneration: () => void
  createParameter: (event: FormEvent<HTMLFormElement>) => void
  renameParameter: (oldName: string, newName: string) => void
  deleteParameter: (name: string) => void
  addValue: (parameterName: string, value: string) => void
  removeValue: (parameterName: string, value: string) => void
  submitAuth: (event: FormEvent<HTMLFormElement>) => void
  toggleRegistration: () => void
  changeUsername: (username: string) => void
  changeEmail: (email: string) => void
  changePassword: (password: string) => void
  changeNewModelName: (name: string) => void
  changeNewParameterName: (name: string) => void
  importFile: (mode: 'model' | 'scenarios', file: File) => void
  exportModel: (format: 'json' | 'xml') => void
  exportSet: (format: 'csv' | 'json' | 'xml') => void
}

export function RspPairwiseView({ state, actions }: { state: PairwiseViewState; actions: PairwiseViewActions }) {
  const { models, selectedName, activeSetName, user, apiUnavailable, loading, message, modal, registering, username, email, password, newModelName, newParameterName, newSetName, strength, isGenerating, workerActive, generationProgress, generationNotice, model, activeSet } = state

  const [light, setLight] = useState(false)
  const [help, setHelp] = useState(false)
  const snapshotDiffers = activeSet?.loaded && (activeSet.parameters.length !== model.parameters.length || activeSet.parameters.some((name, index) => name !== model.parameters[index]?.name))

  return <div className={`app-shell ${light ? 'light-mode' : 'dark-mode'}`}>
    <header className="topbar">
      <div className="brand-area">
        <div className="brand"><span className="brand-mark"><Layers size={15} /></span><strong>RSP Pairwise</strong><span className="prototype-label">Statický klient</span></div>
        <span className="divider" />
        <div className="context-label"><span>ČVUT FEL PM2</span><span>/</span><strong>Webová alternativa ACTS 3.2</strong></div>
      </div>
      <div className="top-actions">
        <button className="icon-button" aria-label="Nápověda" onClick={() => setHelp(true)}><HelpCircle size={15} /></button>
        <button className="icon-button" aria-label={light ? 'Tmavý motiv' : 'Světlý motiv'} onClick={() => setLight(!light)}>{light ? <Moon size={15} /> : <Sun size={15} />}</button>
        {user ? <div className="user-badge logged"><UserCheck size={14} /><span>Uživatel: <strong>{user}</strong></span><button aria-label="Odhlásit se" onClick={actions.logout}><LogOut size={14} /></button></div> : <div className="user-badge guest"><UserX size={14} /><span>Režim: <strong>Nepřihlášen</strong></span><button onClick={actions.openAuth}><LogIn size={14} /> Přihlásit</button></div>}
      </div>
    </header>

    <div className="app-body">
      <aside className="sidebar">
        <section className="sidebar-section models-section">
          <div className="section-heading"><span>Moje modely</span><FolderPlus size={16} /></div>
          <form className="api-inline-form" onSubmit={actions.createModel}><input aria-label="Název nového modelu" value={newModelName} onChange={(event) => actions.changeNewModelName(event.target.value)} placeholder="Název modelu" maxLength={256} /><button aria-label="Vytvořit model" title="Vytvořit model"><Plus size={14} /></button></form>
          <label className="outline-button file-button">Import modelu<input type="file" accept=".json,.xml" disabled={state.fileBusy} onChange={(event) => { const file = event.target.files?.[0]; if (file) actions.importFile('model', file); event.target.value = '' }} /></label>
          <div className="model-list">
            {models.map((item) => <button key={item.id} className={`model-item ${item.name === selectedName ? 'active' : ''}`} onClick={() => actions.selectModel(item.name)}><span><FileCode2 size={14} /><span className="truncate">{item.name}</span></span><small>{item.parameters.length} p</small></button>)}
            {!loading && !models.length && <p className="empty-note">Zatím nemáte žádný model.</p>}
            {!user && <p className="empty-note">Hostovská data jsou pouze v paměti této stránky. Obnovením stránky se ztratí; předtím je exportujte.</p>}
          </div>
        </section>
        <section className="sidebar-section set-section">
          <div className="section-heading"><span>Uložené sady testů</span><span className="count-badge">{model.sets.length}</span></div>
          <div className="set-list">
            {model.sets.map((item) => <div className={`set-item ${item.name === activeSetName ? 'active' : ''}`} key={item.id}><button className="api-set-select" onClick={() => actions.loadSet(item.name)}><span className="set-title"><strong>{item.name}</strong></span><span className="set-meta"><em>{item.strength}-way</em></span></button><button className="quiet-icon" aria-label={`Smazat sadu ${item.name}`} onClick={() => actions.deleteSet(item.name)}><Trash2 size={13} /></button></div>)}
            {!model.sets.length && <p className="empty-note">Žádné uložené sady.</p>}
          </div>
        </section>
        <footer className="sidebar-footer"><button className="delete-model" disabled={!model.name} onClick={actions.deleteModel}><Trash2 size={14} />Smazat tento model</button></footer>
      </aside>

      <main className="workspace">
        {apiUnavailable && <div className="locked-banner" role="alert"><span>API není dostupné. Hostovský režim můžete používat dál.</span>{user && <div className="file-actions"><button onClick={actions.retryApi}>Zkusit znovu</button><button onClick={actions.useGuest}>Pracovat jako host</button></div>}</div>}
        <section className="workspace-toolbar">
          <div className="model-title">
            <label htmlFor="model-name">Název modelu systému<input id="model-name" key={model.name} defaultValue={model.name} onBlur={(event) => actions.renameModel(event.target.value)} disabled={!model.name} /></label>
            <div className="parameter-count">Počet parametrů: <strong>{model.parameters.length} / 100</strong></div>
          </div>
          <div className="file-actions" aria-label="Práce se soubory">
            <span>Model:</span><button className="small-button" disabled={!model.name} onClick={() => actions.exportModel('json')}>JSON</button><button className="small-button" disabled={!model.name} onClick={() => actions.exportModel('xml')}>XML</button>
            <label className="outline-button file-button">Import scénářů<input type="file" accept=".csv,.json,.xml" disabled={!model.name || state.fileBusy} onChange={(event) => { const file = event.target.files?.[0]; if (file) actions.importFile('scenarios', file); event.target.value = '' }} /></label>
          </div>
          <div className="generator-panel">
            <label>Síla pokrytí (N-way)<select value={strength} disabled={isGenerating} onChange={(event) => actions.changeStrength(Number(event.target.value))}>{[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}-way</option>)}</select></label>
            <label>Název nové sady<input value={newSetName} onChange={(event) => actions.changeNewSetName(event.target.value)} placeholder="např. Pairwise produkce" maxLength={256} /></label>
            <button className="generate-button" disabled={isGenerating || !model.name || !model.parameters.length || model.parameters.some((parameter) => !parameter.values.length)} aria-busy={isGenerating} onClick={actions.generateSet}><Table2 size={14} />{isGenerating ? 'Generuji…' : 'Generovat a uložit sadu'}</button>
            {(generationNotice || generationProgress || isGenerating) && <div className="generation-feedback" role="status" aria-live="polite">{generationNotice && <span className="generation-warning">{generationNotice}</span>}{generationProgress && <span>{generationProgress}</span>}{workerActive && <button className="outline-button generation-cancel" type="button" onClick={actions.cancelGeneration}>Zrušit výpočet</button>}</div>}
          </div>
        </section>

        <div className="split-workspace">
          <section className="parameters-panel">
            <div className="panel-heading"><span><SlidersHorizontal size={16} />Parametry a třídy ekvivalence</span></div>
            {model.name && <form className="api-inline-form" onSubmit={actions.createParameter}><input aria-label="Název nového parametru" value={newParameterName} onChange={(event) => actions.changeNewParameterName(event.target.value)} placeholder="Název parametru" maxLength={256} /><button title="Přidat parametr" disabled={model.parameters.length >= 100}><Plus size={14} /> Přidat</button></form>}
            <div className="parameters-list">
              {model.parameters.map((parameter) => <ParameterRow key={parameter.id} parameter={parameter} disabled={false} onRename={(name) => actions.renameParameter(parameter.name, name)} onDelete={() => actions.deleteParameter(parameter.name)} onAdd={(value) => actions.addValue(parameter.name, value)} onRemove={(value) => actions.removeValue(parameter.name, value)} />)}
              {!model.parameters.length && <p className="empty-note">{loading ? 'Načítání dat…' : 'Vyberte nebo vytvořte model a přidejte parametry.'}</p>}
            </div>
          </section>

          <section className="matrix-panel">
            <div className="panel-heading matrix-heading"><div className="matrix-title"><span><Table2 size={16} />{activeSet?.name ?? 'Vyberte uloženou sadu'}</span>{activeSet && <span className="blue-badge">{activeSet.strength}-way</span>}</div><div className="export-actions"><span>Export sady:</span>{(['csv', 'json', 'xml'] as const).map((format) => <button key={format} className="small-button" disabled={!activeSet} onClick={() => actions.exportSet(format)}>{format.toUpperCase()}</button>)}</div></div>
            <div className="locked-banner"><span><Save size={12} />{snapshotDiffers ? 'Hlavičky sady se liší od aktuálních parametrů modelu.' : user ? 'Sady se načítají a ukládají přes API.' : 'Hostovské sady zůstávají pouze v paměti stránky.'}</span></div>
            <div className="matrix-scroll"><div className="table-card"><table><thead><tr><th className="id-col">ID</th>{(activeSet?.loaded ? activeSet.parameters : model.parameters.map((p) => p.name)).map((name, index) => <th key={`${name}-${index}`}>{name}</th>)}</tr></thead><tbody>{activeSet?.tests.length ? activeSet.tests.map((row, index) => <tr key={`${activeSet.id}-${index}`}><td className="id-col">{index + 1}</td>{row.map((cell, cellIndex) => <td key={`${index}-${cellIndex}`}>{cell}</td>)}</tr>) : <tr><td className="empty-matrix" colSpan={(activeSet?.parameters.length || model.parameters.length) + 1}>{activeSet ? activeSet.loaded ? 'Sada neobsahuje scénáře.' : 'Načítám sadu…' : 'Zatím není vybraná žádná sada scénářů.'}</td></tr>}</tbody></table></div></div>
          </section>
        </div>
      </main>
    </div>

    {help && <div className="modal-backdrop"><section className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="help-title"><div className="dialog-header"><h2 id="help-title">Nápověda</h2><button className="quiet-icon" aria-label="Zavřít nápovědu" onClick={() => setHelp(false)}><X size={16} /></button></div><div className="help-list"><article><strong>Model a parametry</strong><p>Vytvořte model, přidejte parametry a jejich hodnoty. Každý model může obsahovat nejvýše 100 parametrů a každý parametr 100 hodnot.</p></article><article><strong>Generování scénářů</strong><p>Zvolte sílu pokrytí a vygenerujte sadu. Výpočet probíhá ve workeru a lze jej zrušit.</p></article><article><strong>Import a export</strong><p>Modely lze přenášet v JSON nebo XML; scénáře v CSV, JSON nebo XML. Sady uchovávají vlastní hlavičky.</p></article><article><strong>Host a přihlášení</strong><p>Hostovská data zůstanou v paměti pouze do obnovení stránky. Přihlášená data se ukládají přes API; prostory se automaticky nesynchronizují.</p></article></div></section></div>}
    {message && (() => { const isSuccess = /\b(uložena|uložen|importován|importována|přihlášen|odhlášení proběhlo|vytvořen|přidán|smazán|přepnuto)\b/i.test(message); const StatusIcon = isSuccess ? Check : X; return <div className={`toast ${isSuccess ? 'success-toast' : 'error-toast'}`} role={isSuccess ? 'status' : 'alert'}><StatusIcon size={15} aria-hidden="true" /><span>{message}</span></div> })()}
    {modal && <div className="modal-backdrop"><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title"><div className="dialog-header"><h2 id="auth-title"><LogIn size={16} />{registering ? 'Registrace' : 'Přihlášení'}</h2><button className="quiet-icon" onClick={actions.closeAuth} aria-label="Zavřít"><X size={16} /></button></div><p className="modal-description">Přihlášení a registrace probíhají přes API. Heslo se neposílá nikam jinam.</p><form className="api-auth-form" onSubmit={actions.submitAuth}>{registering && <label>Uživatelské jméno<input required maxLength={128} value={username} onChange={(event) => actions.changeUsername(event.target.value)} /></label>}<label>E-mail<input required type="email" maxLength={256} autoComplete="email" value={email} onChange={(event) => actions.changeEmail(event.target.value)} /></label><label>Heslo<input required type="password" minLength={registering ? 15 : undefined} maxLength={128} autoComplete={registering ? 'new-password' : 'current-password'} value={password} onChange={(event) => actions.changePassword(event.target.value)} /></label><div className="modal-actions"><button className="primary-button" type="submit">{registering ? 'Zaregistrovat se' : 'Přihlásit se'}</button><button className="outline-button" type="button" onClick={actions.toggleRegistration}>{registering ? 'Mám účet' : 'Vytvořit účet'}</button></div></form></section></div>}
  </div>
}

function ParameterRow({ parameter, disabled, onRename, onDelete, onAdd, onRemove }: { parameter: Parameter; disabled: boolean; onRename: (name: string) => void; onDelete: () => void; onAdd: (value: string) => void; onRemove: (value: string) => void }) {
  const [value, setValue] = useState('')
  return <article className="parameter-card"><div className="parameter-head"><label className="parameter-name"><span>{parameter.name}</span><input aria-label={`Název parametru ${parameter.name}`} key={parameter.name} defaultValue={parameter.name} onBlur={(event) => onRename(event.target.value)} maxLength={256} disabled={disabled} /></label><div className="parameter-meta"><span>{parameter.values.length} hodnot</span><button className="quiet-icon" disabled={disabled} onClick={onDelete} aria-label={`Smazat parametr ${parameter.name}`}><Trash2 size={14} /></button></div></div><div className="value-tags">{parameter.values.map((item) => <span className="value-tag" key={item}>{item}<button disabled={disabled} onClick={() => onRemove(item)} aria-label={`Odebrat ${item}`}><X size={12} /></button></span>)}</div><form className="add-value" onSubmit={(event) => { event.preventDefault(); if (value) { onAdd(value); setValue('') } }}><input aria-label={`Nová hodnota pro ${parameter.name}`} value={value} onChange={(event) => setValue(event.target.value)} placeholder="Nová hodnota…" maxLength={512} disabled={disabled || parameter.values.length >= 100} /><button disabled={disabled || parameter.values.length >= 100}><Plus size={13} /> Přidat</button></form></article>
}
