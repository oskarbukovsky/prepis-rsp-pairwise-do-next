'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, apiPost, readUsernameCookie, type ApiModel, type ApiSavedSet } from '@/lib/api'
import { parseModel, parseScenarios, downloadModel, downloadScenarios } from '@/lib/pairwise-files'
import { RspPairwiseView, type Model, type Parameter, type TestSet } from './rsp-pairwise-view'

type WorkerMessage = { type: 'progress'; parameterIndex: number; parameterCount: number } | { type: 'complete'; tests: string[][] } | { type: 'error'; message: string }
const emptyModel = (): Model => ({ id: '', name: '', parameters: [], sets: [] })
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Požadavek se nepodařilo dokončit.'
const uniqueName = (name: string, existing: string[], limit = 256) => {
  const value = name.trim()
  if (!value || value.length > limit) throw new Error(`Název musí obsahovat 1 až ${limit} znaků.`)
  if (existing.includes(value)) throw new Error(`Položka „${value}“ již existuje.`)
  return value
}
const mutationIntervalMs = 200

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await mapper(items[index] as T)
    }
  }))
  return results
}

export function RspPairwiseApi() {
  const [guestModels, setGuestModels] = useState<Model[]>([])
  const [accountModels, setAccountModels] = useState<Model[]>([])
  const [guestSelected, setGuestSelected] = useState('')
  const [accountSelected, setAccountSelected] = useState('')
  const [activeSetName, setActiveSetName] = useState('')
  const [user, setUser] = useState<string | null>(null)
  const [apiUnavailable, setApiUnavailable] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [modal, setModal] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newModelName, setNewModelName] = useState('')
  const [newParameterName, setNewParameterName] = useState('')
  const [newSetName, setNewSetName] = useState('')
  const [strength, setStrength] = useState(2)
  const [isGenerating, setIsGenerating] = useState(false)
  const [workerActive, setWorkerActive] = useState(false)
  const [generationProgress, setGenerationProgress] = useState('')
  const [generationNotice, setGenerationNotice] = useState('')
  const [fileBusy, setFileBusy] = useState(false)
  const epochRef = useRef(0)
  const cancelGenerationRef = useRef<(() => void) | null>(null)
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve())
  const lastMutationAtRef = useRef(0)
  const userRef = useRef<string | null>(null)
  const models = user ? accountModels : guestModels
  const selectedName = user ? accountSelected : guestSelected
  const setSelectedName = user ? setAccountSelected : setGuestSelected
  const setModels = user ? setAccountModels : setGuestModels
  const model = useMemo(() => models.find((item) => item.name === selectedName) ?? emptyModel(), [models, selectedName])
  const activeSet = model.sets.find((item) => item.name === activeSetName) ?? null

  const switchUser = useCallback((next: string | null) => {
    epochRef.current++
    cancelGenerationRef.current?.()
    userRef.current = next
    if (next) { setAccountModels([]); setAccountSelected('') }
    setUser(next)
    setActiveSetName('')
    setGenerationNotice('')
  }, [])
  const showError = useCallback((error: unknown) => {
    if (error instanceof ApiError && (error.status === 0 || error.status >= 500 || error.status === 404)) setApiUnavailable(true)
    if (error instanceof ApiError && error.status === 429) {
      const waitSeconds = error.retryAfterMs === undefined ? null : Math.max(1, Math.ceil(error.retryAfterMs / 1000))
      const retryMessage = waitSeconds ? ` Počkejte ${waitSeconds} s a zkuste to znovu.` : ' Počkejte chvíli a zkuste to znovu.'
      setMessage(`${errorText(error)}${retryMessage} Pokud se změna neprojeví, po odeznění limitu obnovte stránku.`)
      return
    }
    setMessage(errorText(error))
  }, [])
  const loadModels = useCallback(async (signedInUser: string, epoch = epochRef.current) => {
    setLoading(true)
    try {
      const result = await apiPost<{ models: string[] }>('models/get')
      const loaded = await mapWithConcurrency(result.models ?? [], 4, async (name): Promise<Model> => {
        const details = await apiPost<ApiModel>('model/get', { m_name: name })
        return { id: name, name, parameters: (details.parameters ?? []).map((p) => ({ id: `${name}/${p.p_name}`, name: p.p_name, values: p.values ?? [] })), sets: (details.sets ?? []).map((s) => ({ id: `${name}/${s.name}`, name: s.name, strength: s.n_way, parameters: [], tests: [], loaded: false })) }
      })
      if (epoch !== epochRef.current) return
      setAccountModels((current) => loaded.map((model) => ({ ...model, sets: model.sets.map((set) => current.find((item) => item.name === model.name)?.sets.find((old) => old.name === set.name && old.loaded) ?? set) })))
      setAccountSelected((current) => loaded.some((item) => item.name === current) ? current : loaded[0]?.name ?? '')
      setApiUnavailable(false)
    } catch (error) {
      if (epoch !== epochRef.current) return
      if (error instanceof ApiError && error.status === 401) {
        switchUser(null)
        setMessage('Relace vypršela. Hostovská data zůstala zachována.')
      } else showError(error)
    } finally {
      if (epoch === epochRef.current || !userRef.current) setLoading(false)
    }
  }, [showError, switchUser])

  useEffect(() => {
    const knownUser = readUsernameCookie()
    if (knownUser) { switchUser(knownUser); void loadModels(knownUser, epochRef.current) }
    return () => { epochRef.current++; cancelGenerationRef.current?.() }
  }, [loadModels, switchUser])

  async function perform<T>(operation: () => Promise<T>, success?: string): Promise<T | null> {
    const epoch = epochRef.current
    try {
      const result = await operation()
      if (epoch !== epochRef.current) return null
      setMessage(success ?? '')
      setApiUnavailable(false)
      return result
    } catch (error) {
      if (epoch !== epochRef.current) return null
      if (error instanceof ApiError && error.status === 401 && userRef.current) {
        switchUser(null)
        setMessage('Relace vypršela. Hostovská data zůstala zachována.')
      } else showError(error)
      return null
    }
  }
  function enqueueMutation<T>(operation: () => Promise<T>): Promise<T> {
    const queued = mutationQueueRef.current.then(async () => {
      const wait = mutationIntervalMs - (Date.now() - lastMutationAtRef.current)
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait))
      try { return await operation() } finally { lastMutationAtRef.current = Date.now() }
    })
    mutationQueueRef.current = queued.then(() => undefined, () => undefined)
    return queued
  }
  function performMutation<T>(operation: () => Promise<T>): Promise<T | null> {
    const epoch = epochRef.current
    return perform(() => enqueueMutation(() => epoch === epochRef.current ? operation() : Promise.resolve(null as T)))
  }
  function updateAccountModel(name: string, fn: (item: Model) => Model) {
    setAccountModels((current) => current.map((item) => item.name === name ? fn(item) : item))
  }
  function updateModel(fn: (item: Model) => Model) { setModels((current) => current.map((item) => item.name === model.name ? fn(item) : item)) }
  function guard(fn: () => void) { try { fn() } catch (error) { showError(error) } }

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault()
    const result = await perform(() => apiPost<Record<string, never>>(registering ? 'register' : 'login', registering ? { username, email, passwd: password } : { email, passwd: password }))
    if (result !== null) {
      const signedInUser = readUsernameCookie() ?? (registering ? username.trim() : email.trim().toLowerCase())
      switchUser(signedInUser); setModal(false); setPassword(''); await loadModels(signedInUser, epochRef.current)
    }
  }
  async function logout() {
    if (await perform(() => apiPost('logout')) !== null) { switchUser(null); setMessage('Odhlášení proběhlo. Hostovská data zůstala zachována.') }
  }
  async function createModel(event: React.FormEvent) {
    event.preventDefault()
    try {
      const name = uniqueName(newModelName, models.map((m) => m.name))
      if (!user) { setGuestModels((current) => [...current, { id: name, name, parameters: [], sets: [] }]); setGuestSelected(name); setActiveSetName('') }
      else {
        if (await performMutation(() => apiPost('model/create', { m_name: name })) !== null) {
          setAccountModels((current) => [...current, { id: name, name, parameters: [], sets: [] }])
          setAccountSelected(name)
          setActiveSetName('')
        } else return
      }
      setNewModelName('')
    } catch (error) { showError(error) }
  }
  async function renameModel(raw: string) {
    if (raw.trim() === model.name) return
    try {
      const name = uniqueName(raw, models.map((m) => m.name))
      if (!user) { updateModel((m) => ({ ...m, id: name, name })); setGuestSelected(name) }
      else if (await performMutation(() => apiPost('model/rename', { m_name: model.name, m_new_name: name })) !== null) {
        const oldName = model.name
        setAccountModels((current) => current.map((item) => item.name === oldName ? {
          ...item,
          id: name,
          name,
          parameters: item.parameters.map((parameter) => ({ ...parameter, id: `${name}/${parameter.name}` })),
          sets: item.sets.map((set) => ({ ...set, id: `${name}/${set.name}` })),
        } : item))
        setAccountSelected(name)
      }
    } catch (error) { showError(error) }
  }
  async function deleteModel() {
    if (!model.name || !window.confirm(`Opravdu smazat model „${model.name}“?`)) return
    if (!user) { const remaining = models.filter((m) => m.name !== model.name); setGuestModels(remaining); setGuestSelected(remaining[0]?.name ?? ''); setActiveSetName('') }
    else if (await performMutation(() => apiPost('model/destroy', { m_name: model.name })) !== null) {
      const remaining = accountModels.filter((item) => item.name !== model.name)
      setAccountModels(remaining)
      setAccountSelected(remaining[0]?.name ?? '')
      setActiveSetName('')
    }
  }
  async function createParameter(event: React.FormEvent) {
    event.preventDefault()
    if (!model.name) return
    try {
      if (model.parameters.length >= 100) throw new Error('Model může mít nejvýše 100 parametrů.')
      const name = uniqueName(newParameterName, model.parameters.map((p) => p.name))
      if (!user) updateModel((m) => ({ ...m, parameters: [...m.parameters, { id: `${m.name}/${name}`, name, values: [] }] }))
      else if (await performMutation(() => apiPost('model/param/create', { m_name: model.name, p_name: name })) !== null) {
        updateAccountModel(model.name, (item) => ({ ...item, parameters: [...item.parameters, { id: `${item.name}/${name}`, name, values: [] }] }))
      } else return
      setNewParameterName('')
    } catch (error) { showError(error) }
  }
  async function renameParameter(oldName: string, raw: string) {
    if (raw.trim() === oldName) return
    try {
      const name = uniqueName(raw, model.parameters.map((p) => p.name))
      if (!user) updateModel((m) => ({ ...m, parameters: m.parameters.map((p) => p.name === oldName ? { ...p, name } : p) }))
      else if (await performMutation(() => apiPost('model/param/rename', { m_name: model.name, p_name: oldName, p_new_name: name })) !== null) {
        updateAccountModel(model.name, (item) => ({ ...item, parameters: item.parameters.map((parameter) => parameter.name === oldName ? { ...parameter, id: `${item.name}/${name}`, name } : parameter) }))
      }
    } catch (error) { showError(error) }
  }
  async function deleteParameter(name: string) {
    if (!window.confirm(`Opravdu smazat parametr „${name}“?`)) return
    if (!user) updateModel((m) => ({ ...m, parameters: m.parameters.filter((p) => p.name !== name) }))
    else if (await performMutation(() => apiPost('model/param/destroy', { m_name: model.name, p_name: name })) !== null) {
      updateAccountModel(model.name, (item) => ({ ...item, parameters: item.parameters.filter((parameter) => parameter.name !== name) }))
    }
  }
  async function addValue(parameterName: string, raw: string) {
    try {
      const parameter = model.parameters.find((p) => p.name === parameterName)
      if (!parameter) return
      if (parameter.values.length >= 100) throw new Error('Parametr může mít nejvýše 100 hodnot.')
      const value = uniqueName(raw, parameter.values, 512)
      if (!user) updateModel((m) => ({ ...m, parameters: m.parameters.map((p) => p.name === parameterName ? { ...p, values: [...p.values, value] } : p) }))
      else if (await performMutation(() => apiPost('model/param/value/add', { m_name: model.name, p_name: parameterName, value })) !== null) {
        updateAccountModel(model.name, (item) => ({ ...item, parameters: item.parameters.map((entry) => entry.name === parameterName ? { ...entry, values: [...entry.values, value] } : entry) }))
      }
    } catch (error) { showError(error) }
  }
  async function removeValue(parameterName: string, value: string) {
    if (!user) updateModel((m) => ({ ...m, parameters: m.parameters.map((p) => p.name === parameterName ? { ...p, values: p.values.filter((v) => v !== value) } : p) }))
    else if (await performMutation(() => apiPost('model/param/value/remove', { m_name: model.name, p_name: parameterName, value })) !== null) {
      updateAccountModel(model.name, (item) => ({ ...item, parameters: item.parameters.map((entry) => entry.name === parameterName ? { ...entry, values: entry.values.filter((current) => current !== value) } : entry) }))
    }
  }
  function runWorker(parameters: Parameter[], coverage: number) {
    return new Promise<string[][]>((resolve, reject) => {
      const worker = new Worker('/ipog.worker.mjs', { type: 'module' })
      setWorkerActive(true)
      const cleanup = () => { window.clearTimeout(timer); worker.terminate(); cancelGenerationRef.current = null; setWorkerActive(false) }
      const fail = (error: Error) => { cleanup(); reject(error) }
      const timer = window.setTimeout(() => fail(new Error('Výpočet překročil limit 60 sekund. Zkuste nižší sílu pokrytí.')), 60_000)
      cancelGenerationRef.current = () => fail(new DOMException('Výpočet byl zrušen.', 'AbortError'))
      worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const response = event.data
        if (response.type === 'progress') setGenerationProgress(`IPOG: parametr ${response.parameterIndex} z ${response.parameterCount}`)
        else if (response.type === 'complete') { cleanup(); resolve(response.tests) }
        else fail(new Error(response.message))
      }
      worker.onerror = (event) => { event.preventDefault(); fail(new Error(event.message || 'IPOG worker se nepodařilo spustit.')) }
      worker.postMessage({ parameters: parameters.map(({ values }) => ({ values })), strength: coverage })
    })
  }
  async function saveSet(set: TestSet) {
    if (!user) { updateModel((m) => ({ ...m, sets: [...m.sets, set] })); setActiveSetName(set.name); return true }
    const epoch = epochRef.current
    if (await performMutation(() => apiPost('model/set/save', { m_name: model.name, name: set.name, n_way: set.strength, data_json: { parameters: set.parameters, tests: set.tests } })) === null) return false
    if (epoch !== epochRef.current) return false
    updateAccountModel(model.name, (item) => ({ ...item, sets: [...item.sets.filter((existing) => existing.name !== set.name), set] }))
    setActiveSetName(set.name)
    return true
  }
  async function generateSet() {
    if (!model.name || !model.parameters.length || isGenerating || model.parameters.some((p) => !p.values.length)) return
    const epoch = epochRef.current
    try {
      const coverage = Math.min(strength, model.parameters.length)
      const name = uniqueName(newSetName.trim() || `Sada ${coverage}-way`, model.sets.map((s) => s.name))
      const parameters = model.parameters.map((p) => p.name)
      setIsGenerating(true)
      setGenerationNotice(coverage < strength ? `Síla pokrytí byla upravena z ${strength}-way na ${coverage}-way podle počtu parametrů.` : '')
      setGenerationProgress('Připravuji IPOG…')
      const tests = await runWorker(model.parameters, coverage)
      if (epoch !== epochRef.current) return
      setGenerationProgress('Ukládám sadu…')
      if (await saveSet({ id: `${model.name}/${name}`, name, strength: coverage, parameters, tests, loaded: true })) { setNewSetName(''); setMessage('Sada byla uložena.') }
    } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) showError(error) }
    finally { setIsGenerating(false); setWorkerActive(false); setGenerationProgress('') }
  }
  async function fetchSet(name: string): Promise<TestSet | null> {
    const existing = model.sets.find((s) => s.name === name)
    if (!existing) return null
    if (!user) return existing
    const saved = await perform(() => apiPost<ApiSavedSet>('model/set/get', { m_name: model.name, name }))
    if (!saved) return null
    const set = { ...existing, parameters: saved.data_json?.parameters ?? [], tests: saved.data_json?.tests ?? [], strength: saved.n_way, loaded: true }
    updateModel((m) => ({ ...m, sets: m.sets.map((s) => s.name === name ? set : s) }))
    return set
  }
  async function loadSet(name: string) { setActiveSetName(name); await fetchSet(name) }
  async function deleteSet(name: string) {
    if (!window.confirm(`Opravdu smazat sadu „${name}“?`)) return
    if (!user) updateModel((m) => ({ ...m, sets: m.sets.filter((s) => s.name !== name) }))
    else if (await performMutation(() => apiPost('model/set/erase', { m_name: model.name, name })) !== null) {
      updateAccountModel(model.name, (item) => ({ ...item, sets: item.sets.filter((set) => set.name !== name) }))
    } else return
    if (activeSetName === name) setActiveSetName('')
  }
  async function importFile(mode: 'model' | 'scenarios', file: File) {
    const epoch = epochRef.current
    setFileBusy(true)
    try {
      const content = await file.text()
      if (epoch !== epochRef.current) return
      if (mode === 'model') {
        const imported = parseModel(file.name, content)
        uniqueName(imported.name, models.map((m) => m.name))
        if (!user) { setGuestModels((current) => [...current, imported]); setGuestSelected(imported.name); setActiveSetName('') }
        else {
          let created = false
          try {
            const current = await apiPost<{ models: string[] }>('models/get')
            uniqueName(imported.name, current.models)
            await apiPost('model/create', { m_name: imported.name }); created = true
            for (const parameter of imported.parameters) {
              if (epoch !== epochRef.current) return
              await apiPost('model/param/create', { m_name: imported.name, p_name: parameter.name })
              for (const value of parameter.values) {
                if (epoch !== epochRef.current) return
                await apiPost('model/param/value/add', { m_name: imported.name, p_name: parameter.name, value })
                await new Promise((resolve) => window.setTimeout(resolve, 120))
              }
            }
            if (epoch !== epochRef.current) return
            setAccountModels((current) => [...current, imported])
            setAccountSelected(imported.name)
            setActiveSetName('')
          } catch (error) {
            if (epoch !== epochRef.current) return
            if (error instanceof ApiError && error.status === 401) {
              switchUser(null)
              setMessage(`Relace vypršela. ${created ? `Model „${imported.name}“ mohl být importován jen částečně; po přihlášení jej zkontrolujte.` : 'Import nebyl proveden.'}`)
              return
            }
            await loadModels(user, epoch)
            throw new Error(created ? `Import se zastavil po částečném zápisu: ${errorText(error)}. Zkontrolujte model „${imported.name}“ na serveru a případně jej ručně opravte nebo smažte.` : errorText(error))
          }
        }
        setMessage('Model byl importován.')
      } else {
        if (!model.name) throw new Error('Nejdříve vyberte model.')
        const set = parseScenarios(file.name, content, model)
        uniqueName(set.name, model.sets.map((s) => s.name))
        if (await saveSet(set)) setMessage(set.parameters.join('\u0000') === model.parameters.map((p) => p.name).join('\u0000') ? 'Sada byla importována.' : 'Sada byla importována. Její hlavičky se liší od aktuálního modelu.')
      }
    } catch (error) {
      if (epoch === epochRef.current) {
        if (error instanceof ApiError && error.status === 401 && userRef.current) { switchUser(null); setMessage('Relace vypršela. Zkontrolujte případný částečně importovaný model po opětovném přihlášení.') }
        else showError(error)
      }
    } finally { setFileBusy(false) }
  }
  async function exportSet(format: 'csv' | 'json' | 'xml') {
    if (!activeSetName) return
    const set = await fetchSet(activeSetName)
    if (set) guard(() => downloadScenarios(model.name, set, format))
  }
  return <RspPairwiseView state={{ models, selectedName, activeSetName, user, apiUnavailable, loading, message, modal, registering, username, email, password, newModelName, newParameterName, newSetName, strength, isGenerating, workerActive, generationProgress, generationNotice, model, activeSet, fileBusy }} actions={{
    retryApi: () => { if (user) void loadModels(user) }, useGuest: () => { if (!fileBusy) { switchUser(null); setMessage('Přepnuto do hostovského režimu. Serverová relace může být stále aktivní.') } }, logout: () => { if (!fileBusy) void logout() }, openAuth: () => { if (!fileBusy) setModal(true) }, closeAuth: () => setModal(false),
    createModel: (event) => { void createModel(event) }, selectModel: (name) => { if (fileBusy) return; epochRef.current++; cancelGenerationRef.current?.(); setLoading(false); setSelectedName(name); setActiveSetName('') }, loadSet: (name) => { void loadSet(name) }, deleteSet: (name) => { void deleteSet(name) }, deleteModel: () => { void deleteModel() }, renameModel: (name) => { void renameModel(name) }, changeStrength: (value) => { setStrength(value); setGenerationNotice('') }, changeNewSetName: setNewSetName, generateSet: () => { void generateSet() }, cancelGeneration: () => { cancelGenerationRef.current?.(); setMessage('Výpočet byl zrušen.') }, createParameter: (event) => { void createParameter(event) }, renameParameter: (oldName, newName) => { void renameParameter(oldName, newName) }, deleteParameter: (name) => { void deleteParameter(name) }, addValue: (name, value) => { void addValue(name, value) }, removeValue: (name, value) => { void removeValue(name, value) }, submitAuth: (event) => { void submitAuth(event) }, toggleRegistration: () => setRegistering((value) => !value), changeUsername: setUsername, changeEmail: setEmail, changePassword: setPassword, changeNewModelName: setNewModelName, changeNewParameterName: setNewParameterName,
    importFile: (mode, file) => { void importFile(mode, file) }, exportModel: (format) => guard(() => downloadModel(model, format)), exportSet: (format) => { void exportSet(format) },
  }} />
}
