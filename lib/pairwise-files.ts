import type { Model, TestSet } from '@/components/rsp-pairwise-view'

const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : ''
const xmlEscape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
const validName = (value: unknown, limit = 256) => {
  const name = text(value).trim()
  if (!name || name.length > limit) throw new Error(`Název nebo hodnota musí obsahovat 1 až ${limit} znaků.`)
  return name
}
function xmlDocument(content: string) {
  const doc = new DOMParser().parseFromString(content, 'application/xml')
  if (doc.querySelector('parsererror') || doc.doctype) throw new Error('Neplatný XML dokument.')
  return doc
}
function validateModel(name: unknown, raw: unknown): Model {
  const modelName = validName(name)
  if (!Array.isArray(raw) || !raw.length || raw.length > 100) throw new Error('Model musí obsahovat 1 až 100 parametrů.')
  const names = new Set<string>()
  const parameters = raw.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Neplatný parametr.')
    const p = item as Record<string, unknown>
    const paramName = validName(p.name)
    if (names.has(paramName)) throw new Error(`Duplicitní parametr „${paramName}“.`)
    names.add(paramName)
    const rawValues = p.equivalenceClasses ?? p.values
    if (!Array.isArray(rawValues) || !rawValues.length || rawValues.length > 100) throw new Error(`Parametr „${paramName}“ musí obsahovat 1 až 100 hodnot.`)
    const values = rawValues.map((value) => validName(value, 512))
    if (new Set(values).size !== values.length) throw new Error(`Parametr „${paramName}“ obsahuje duplicitní hodnoty.`)
    return { id: `${modelName}/${paramName}`, name: paramName, values }
  })
  return { id: modelName, name: modelName, parameters, sets: [] }
}
export function parseModel(filename: string, content: string): Model {
  if (/\.json$/i.test(filename)) {
    let object: Record<string, unknown>
    try { object = JSON.parse(content) } catch { throw new Error('Soubor není platný JSON.') }
    if (!object || typeof object !== 'object' || Array.isArray(object)) throw new Error('Kořen JSON musí být objekt.')
    return validateModel(object.modelName ?? object.name, object.parameters)
  }
  if (/\.xml$/i.test(filename)) {
    const root = xmlDocument(content).documentElement
    if (!['System', 'Model'].includes(root.tagName)) throw new Error('Očekáván XML element System nebo Model.')
    const container = root.querySelector(':scope > Parameters')
    if (!container || Array.from(container.children).some((el) => el.tagName !== 'Parameter')) throw new Error('Neplatná sekce Parameters.')
    return validateModel(root.getAttribute('name') ?? root.querySelector(':scope > Name')?.textContent, Array.from(container.children).map((el) => ({ name: el.getAttribute('name') ?? el.querySelector(':scope > Name')?.textContent, values: Array.from(el.querySelectorAll(':scope > values > value, :scope > Values > Value, :scope > values > Value, :scope > Values > value')).map((v) => v.textContent ?? '') })))
  }
  throw new Error('Model musí být soubor JSON nebo XML.')
}
function parseCsv(content: string) {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false; let closed = false
  content = content.replace(/^\uFEFF/, '')
  for (let i = 0; i < content.length; i++) {
    const c = content[i]
    if (quoted) {
      if (c === '"' && content[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') { quoted = false; closed = true }
      else cell += c
    } else if (c === '"') {
      if (cell || closed) throw new Error('Neplatné uvozovky v CSV.')
      quoted = true
    } else if (c === ',' || c === '\n' || c === '\r') {
      row.push(cell); cell = ''; closed = false
      if (c !== ',') { rows.push(row); row = []; if (c === '\r' && content[i + 1] === '\n') i++ }
    } else { if (closed) throw new Error('Neplatné znaky za uvozovkami v CSV.'); cell += c }
  }
  if (quoted) throw new Error('Neuzavřené uvozovky v CSV.')
  if (row.length || cell || closed) { row.push(cell); rows.push(row) }
  return rows
}
export function parseScenarios(filename: string, content: string, model: Model): TestSet {
  let name = filename.replace(/\.(csv|json|xml)$/i, '')
  let strength = Math.min(2, Math.max(1, model.parameters.length))
  let headers: string[] = []; let rows: string[][] = []
  if (/\.json$/i.test(filename)) {
    let obj: Record<string, unknown>
    try { obj = JSON.parse(content) } catch { throw new Error('Soubor není platný JSON.') }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Kořen JSON musí být objekt.')
    name = text(obj.setName ?? obj.set) || name
    const parsedStrength = Number(obj.strength ?? text(obj.coverageStrength).match(/\d+/)?.[0])
    if (Number.isInteger(parsedStrength) && parsedStrength >= 1 && parsedStrength <= 6) strength = parsedStrength
    if (Array.isArray(obj.tests)) {
      headers = Array.isArray(obj.parameters) ? obj.parameters.map(text) : model.parameters.map((p) => p.name)
      rows = obj.tests.map((r) => { if (!Array.isArray(r)) throw new Error('Scénář musí být pole hodnot.'); return r.map(text) })
    } else if (Array.isArray(obj.testCases) && obj.testCases.length) {
      const first = obj.testCases[0]
      if (!first || typeof first !== 'object' || Array.isArray(first)) throw new Error('Neplatný testovací scénář.')
      headers = Array.isArray(obj.parameters) ? obj.parameters.map(text) : Object.keys(first)
      rows = obj.testCases.map((r) => { if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('Neplatný testovací scénář.'); return headers.map((h) => text((r as Record<string, unknown>)[h])) })
    } else throw new Error('Soubor musí obsahovat pole tests nebo testCases.')
  } else if (/\.csv$/i.test(filename)) {
    const parsed = parseCsv(content); headers = parsed.shift() ?? []; rows = parsed
  } else if (/\.xml$/i.test(filename)) {
    const root = xmlDocument(content).documentElement
    if (root.tagName !== 'TestSet') throw new Error('Očekáván XML element TestSet.')
    name = root.getAttribute('name') || name
    const parsedStrength = Number(root.getAttribute('strength')?.match(/\d+/)?.[0])
    if (Number.isInteger(parsedStrength) && parsedStrength >= 1 && parsedStrength <= 6) strength = parsedStrength
    headers = Array.from(root.querySelectorAll(':scope > Parameters > Parameter')).map((el) => el.getAttribute('name') ?? el.textContent ?? '')
    const cases = Array.from(root.querySelectorAll(':scope > TestCases > TestCase'))
    rows = cases.map((el) => Array.from(el.querySelectorAll(':scope > Value')).map((v) => v.textContent ?? ''))
    if (!headers.length && cases[0]) headers = Array.from(cases[0].querySelectorAll(':scope > Value')).map((v, i) => v.getAttribute('parameter') || `Parametr_${i + 1}`)
  } else throw new Error('Scénáře musí být soubor CSV, JSON nebo XML.')
  name = validName(name)
  headers = headers.map((h) => validName(h))
  if (!headers.length || headers.length > 100 || new Set(headers).size !== headers.length) throw new Error('Hlavička musí obsahovat 1 až 100 jedinečných názvů.')
  if (!rows.length || rows.some((r) => r.length !== headers.length)) throw new Error('Scénáře musí obsahovat řádky se stejným počtem hodnot jako hlavička.')
  return { id: `${model.name}/${name}`, name, strength, parameters: headers, tests: rows, loaded: true }
}
function download(content: string, name: string, format: string) {
  const blob = new Blob([content], { type: `${format === 'csv' ? 'text/csv' : `application/${format}`};charset=utf-8` })
  const url = URL.createObjectURL(blob); const link = document.createElement('a')
  link.href = url; link.download = `${name.replace(/[^\p{L}\p{N}_.-]+/gu, '_') || 'export'}.${format}`; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function downloadModel(model: Model, format: 'json' | 'xml') {
  if (!model.name || !model.parameters.length || model.parameters.some((p) => !p.values.length)) throw new Error('Model musí mít název a alespoň jeden parametr s hodnotami.')
  const result = format === 'json' ? JSON.stringify({ modelName: model.name, parameters: model.parameters.map((p) => ({ name: p.name, equivalenceClasses: p.values })) }, null, 2) : `<?xml version="1.0" encoding="UTF-8"?>\n<System name="${xmlEscape(model.name)}"><Parameters>${model.parameters.map((p) => `<Parameter name="${xmlEscape(p.name)}"><values>${p.values.map((v) => `<value>${xmlEscape(v)}</value>`).join('')}</values></Parameter>`).join('')}</Parameters></System>`
  download(result, `${model.name}_model`, format)
}
export function downloadScenarios(modelName: string, set: TestSet, format: 'csv' | 'json' | 'xml') {
  if (!set.tests.length || !set.parameters.length) throw new Error('Sada neobsahuje scénáře nebo hlavičky.')
  const result = format === 'csv' ? [set.parameters, ...set.tests].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\r\n') : format === 'json' ? JSON.stringify({ model: modelName, setName: set.name, set: set.name, strength: set.strength, coverageStrength: `${set.strength}-way`, parameters: set.parameters, testCasesCount: set.tests.length, tests: set.tests, testCases: set.tests.map((row) => Object.fromEntries(set.parameters.map((h, i) => [h, row[i]]))) }, null, 2) : `<?xml version="1.0" encoding="UTF-8"?>\n<TestSet name="${xmlEscape(set.name)}" model="${xmlEscape(modelName)}" strength="${set.strength}-way"><Parameters>${set.parameters.map((h) => `<Parameter name="${xmlEscape(h)}" />`).join('')}</Parameters><TestCases>${set.tests.map((row, i) => `<TestCase id="${i + 1}">${row.map((cell, j) => `<Value parameter="${xmlEscape(set.parameters[j])}">${xmlEscape(cell)}</Value>`).join('')}</TestCase>`).join('')}</TestCases></TestSet>`
  download(result, set.name, format)
}
