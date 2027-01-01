import { useEffect, useMemo, useState } from 'react'
import { tokenizeMath } from '../../lib/mathTokenize.js'

let enginePromise
let engine
const renders = new Map()
const CACHE_SIZE = 128

function loadEngine() {
  if (!enginePromise) {
    enginePromise = import('../../lib/katexBundle.js').then(module => {
      engine = module.default
      return engine
    }).catch(() => null)
  }
  return enginePromise
}

function renderMath(token, katex) {
  const key = JSON.stringify([token.value, token.display])
  if (renders.has(key)) {
    const result = renders.get(key)
    renders.delete(key)
    renders.set(key, result)
    return result
  }
  let result = null
  try {
    result = katex.renderToString(token.value, {
      displayMode: token.display,
      throwOnError: false,
      trust: false,
      strict: 'ignore',
      maxExpand: 1000,
      maxSize: 20,
      output: 'htmlAndMathml',
    })
  } catch {
    // Keep the original source visible when a formula cannot be rendered.
  }
  renders.set(key, result)
  if (renders.size > CACHE_SIZE) renders.delete(renders.keys().next().value)
  return result
}

export default function MathText({ children }) {
  const tokens = useMemo(() => tokenizeMath(children), [children])
  const hasMath = tokens.some(token => token.type === 'math')
  const [katex, setKatex] = useState(() => engine)

  useEffect(() => {
    if (!hasMath || katex) return undefined
    let active = true
    loadEngine().then(value => { if (active) setKatex(value) })
    return () => { active = false }
  }, [hasMath, katex])

  return tokens.map((token, index) => {
    if (token.type === 'text') return token.value
    if (!katex) return token.source
    const html = renderMath(token, katex)
    if (html === null) return <code key={index} className="text-slate">{token.source}</code>
    return <span key={index} dangerouslySetInnerHTML={{ __html: html }} />
  })
}
