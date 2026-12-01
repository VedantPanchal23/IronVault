import { describe, expect, it, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// Mock matchMedia, showModal, and relative /api/* fetches for happy-dom
beforeEach(() => {
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ items: [], friends: [], users: [], invites: [], tokens: [] }), { status: 200 }))
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
  }
})

describe('IronVault web store, UI & components', () => {
  it('defines light & dark color-schemes and accessible contrast tokens in CSS', () => {
    const tokens = fs.readFileSync(path.resolve('src/styles/tokens.css'), 'utf8')
    const shell = fs.readFileSync(path.resolve('src/styles/shell.css'), 'utf8')
    expect(tokens).toContain('color-scheme: dark')
    expect(tokens).toContain('color-scheme: light')
    expect(tokens).toContain('--acc: #a3e635')
    expect(shell).toContain('overscroll-behavior: contain')
    expect(shell).toContain('dialog.sheet::backdrop')
  })

  it('useStore loads demo profile cleanly and supports undo toast + rest timer in useUI', async () => {
    const { useStore } = await import('../src/store/useStore.js')
    const { useUI } = await import('../src/store/useUI.js')

    useStore.getState().loadDemo()
    const { S, guest } = useStore.getState()
    expect(guest).toBe(true)
    expect(S.workouts.length).toBeGreaterThan(5)
    expect(S.routines.length).toBeGreaterThan(1)

    useUI.getState().startRest(120, { label: 'Bench Press' })
    expect(useUI.getState().timer?.left).toBe(120)
    useUI.getState().addRest(-15)
    expect(useUI.getState().timer?.left).toBe(105)
    useUI.getState().pauseRest()
    expect(useUI.getState().timer?.paused).toBe(true)
    useUI.getState().skipRest()
    expect(useUI.getState().timer).toBeNull()

    const fn = vi.fn()
    useUI.getState().showToast('Removed set', { label: 'Undo', onAction: fn })
    expect(useUI.getState().toastMsg).toBe('Removed set')
    useUI.getState().runToastAction()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('PlateVisualizer calculates exact per-side plates for 90kg barbell', async () => {
    const { default: PlateVisualizer } = await import('../src/components/PlateVisualizer.jsx')
    const { useStore } = await import('../src/store/useStore.js')
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(<PlateVisualizer S={useStore.getState().S} cfg={{ id: '0025' }} weight={90} />)
    })

    expect(host.textContent).toContain('25 + 10 kg')
    await act(async () => { root.unmount() })
    host.remove()
  })

  it('DialogSheet uses native <dialog> without redundant ARIA traps', async () => {
    const { default: DialogSheet } = await import('../src/components/DialogSheet.jsx')
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(
        <DialogSheet open title="Test Sheet" onClose={() => {}}>
          <p>Inside</p>
        </DialogSheet>
      )
    })

    const dlg = host.querySelector('dialog')
    expect(dlg).toBeTruthy()
    expect(dlg.hasAttribute('open')).toBe(true)
    expect(dlg.getAttribute('role')).toBeNull()
    expect(dlg.getAttribute('aria-modal')).toBeNull()

    await act(async () => { root.unmount() })
    host.remove()
  })

  it('Home, Plan, Stats, Library & Settings views render demo data cleanly', async () => {
    const { useStore } = await import('../src/store/useStore.js')
    useStore.getState().loadDemo()

    const [
      { default: Home },
      { default: Plan },
      { default: Workout },
      { default: Stats },
      { default: History },
      { default: Library },
      { default: Friends },
      { default: Coach },
      { default: Settings },
      { default: Login },
    ] = await Promise.all([
      import('../src/views/Home.jsx'),
      import('../src/views/Plan.jsx'),
      import('../src/views/Workout.jsx'),
      import('../src/views/Stats.jsx'),
      import('../src/views/History.jsx'),
      import('../src/views/Library.jsx'),
      import('../src/views/Friends.jsx'),
      import('../src/views/Coach.jsx'),
      import('../src/views/Settings.jsx'),
      import('../src/views/Login.jsx'),
    ])

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    for (const [Comp, textMatch] of [
      [Home, 'Week streak'],
      [Plan, 'Weekly schedule'],
      [Workout, 'No active workout'],
      [Stats, 'Structural Balance'],
      [History, 'Import CSV'],
      [Library, 'Exercises'],
      [Friends, 'Friends'],
      [Coach, 'Coach'],
      [Settings, 'Backups & Data'],
      [Login, 'Create account'],
    ]) {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <Comp />
          </MemoryRouter>
        )
      })
      expect(host.textContent).toContain(textMatch)
      if (Comp === Stats) {
        expect(host.textContent).not.toContain('NaN')
      }
    }

    await act(async () => { root.unmount() })
    host.remove()
  })

  it('CSV import in History preserves state, Plan shows exercise names, Workout supports compact/focus, and Picker honors initialCreating', async () => {
    const { useStore } = await import('../src/store/useStore.js')
    const [{ default: History }, { default: Plan }, { default: Workout }, { default: ExercisePickerSheet }] = await Promise.all([
      import('../src/views/History.jsx'),
      import('../src/views/Plan.jsx'),
      import('../src/views/Workout.jsx'),
      import('../src/sheets/ExercisePickerSheet.jsx'),
    ])

    useStore.getState().loadDemo()
    const beforeCount = useStore.getState().S.workouts.length
    const beforeRoutines = useStore.getState().S.routines.length
    const csv = 'date,workout,exercise,exercise_id,set,weight,unit,reps\n2025-05-01,Push Extra,barbell bench press,0025,1,100,kg,5\n'

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(<MemoryRouter><History /></MemoryRouter>)
    })
    const fileInput = host.querySelector('input[type="file"][accept*=".csv"]')
    expect(fileInput).toBeTruthy()
    await act(async () => {
      Object.defineProperty(fileInput, 'files', {
        configurable: true,
        value: [{ text: async () => csv }],
      })
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise(r => setTimeout(r, 20))
    })
    expect(useStore.getState().S.workouts.length).toBe(beforeCount + 1)
    expect(useStore.getState().S.routines.length).toBe(beforeRoutines)

    await act(async () => {
      root.render(<MemoryRouter><Plan /></MemoryRouter>)
    })
    expect(host.textContent.toLowerCase()).toContain('barbell bench press')

    await act(async () => {
      useStore.getState().update(s => {
        s.workoutView = 'compact'
        s.effort = 'rpe'
        s.active = {
          id: 'act1',
          d: '2026-12-01',
          start: Date.now(),
          name: 'Push Check',
          entries: [{ id: '0025', sets: [{ w: 90, r: 5, done: false }] }],
        }
      })
      root.render(<MemoryRouter><Workout /></MemoryRouter>)
    })
    expect(host.querySelector('.ex-card.compact')).toBeTruthy()
    expect(host.querySelector('.sleeve-wrap')).toBeNull()
    expect(host.textContent).toContain('Auto ramp')
    expect(host.textContent).toContain('RPE')

    await act(async () => {
      root.render(<ExercisePickerSheet initialCreating substituteFor="0025" title="Custom" close={() => {}} />)
    })
    expect(host.textContent).toContain('Save & Pick')
    expect(host.textContent).toContain('Suggested substitutes')

    const { default: Stats } = await import('../src/views/Stats.jsx')
    await act(async () => {
      root.render(<MemoryRouter><Stats /></MemoryRouter>)
    })
    expect(host.textContent).toContain('Lifetime Vault')
    const calBtn = [...host.querySelectorAll('button[role="tab"]')].find(b => b.textContent.includes('Calendar'))
    expect(calBtn).toBeTruthy()
    await act(async () => { calBtn.click() })
    expect(host.textContent).toContain('Daily readiness')

    const toolsBtn = [...host.querySelectorAll('button[role="tab"]')].find(b => b.textContent.includes('Tools'))
    expect(toolsBtn).toBeTruthy()
    await act(async () => { toolsBtn.click() })
    expect(host.textContent).toContain('1RM & % Load Table')

    await act(async () => { root.unmount() })
    host.remove()
  })

  it('Settings AI Coach presets save per-device key and Coach executes browser BYO ask/create into Plan & Week', async () => {
    localStorage.clear()
    const { useStore } = await import('../src/store/useStore.js')
    const [{ default: Settings }, { default: Coach }] = await Promise.all([
      import('../src/views/Settings.jsx'),
      import('../src/views/Coach.jsx'),
    ])
    useStore.setState({ user: null })
    useStore.getState().loadDemo()

    let failGemini = false
    const origFetch = globalThis.fetch
    globalThis.fetch = async (url, init = {}) => {
      const s = String(url)
      if (s.includes('api.groq.com/openai/v1/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'llama-3.3-70b-versatile' }] }), { status: 200 })
      }
      if (s.includes('api.groq.com/openai/v1/chat/completions')) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ coach_contract: 1, answer: 'Backup Groq answered cleanly!' }) } }],
        }), { status: 200 })
      }
      if (s.includes('generativelanguage.googleapis.com') && s.includes('/models') && !/generateContent/i.test(s)) {
        return new Response(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }), { status: 200 })
      }
      if (s.includes('generativelanguage.googleapis.com') && /generateContent/i.test(s)) {
        if (failGemini) return new Response(JSON.stringify({ error: { message: 'quota or auth failed' } }), { status: 403 })
        const body = JSON.parse(init.body || '{}')
        const userText = body.contents?.[0]?.parts?.[0]?.text || ''
        if (/"task"\s*:\s*"create"/.test(userText)) {
          return new Response(JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    coach_contract: 1,
                    opengym_plan: 1,
                    name: 'AI 5-Day Split',
                    summary: 'Added balanced 4-routine AI split.',
                    basedOn: 'barbell profile',
                    week: { 0: 'rest', 1: 'r1', 2: 'r2', 3: 'r3', 4: 'rest', 5: 'r4', 6: 'rest' },
                    routines: [
                      { id: 'r1', name: 'AI Push', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 8 }] },
                      { id: 'r2', name: 'AI Pull', ex: [{ id: '0027', sets: 3, mode: 'reps', reps: 8 }] },
                      { id: 'r3', name: 'AI Legs', ex: [{ id: '0043', sets: 3, mode: 'reps', reps: 6 }] },
                      { id: 'r4', name: 'AI Upper', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 10 }] },
                    ],
                    customEx: [],
                  }),
                }],
              },
            }],
          }), { status: 200 })
        }
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ coach_contract: 1, answer: 'Focus on progressive overload and 2 min rest.' }) }] } }],
        }), { status: 200 })
      }
      return origFetch(url, init)
    }

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(<MemoryRouter><Settings /></MemoryRouter>)
      })
      const geminiBtn = [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Google Gemini')
      expect(geminiBtn).toBeTruthy()
      await act(async () => { geminiBtn.click() })

      const keyInput = host.querySelector('input[type="password"][aria-label="API Key"]')
      expect(keyInput).toBeTruthy()
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      await act(async () => {
        setter.call(keyInput, 'AIzaBrowserFriendKey12345678901234567890')
        keyInput.dispatchEvent(new Event('input', { bubbles: true }))
        keyInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const testBtn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Test & Load Models'))
      await act(async () => {
        testBtn.click()
        await new Promise(r => setTimeout(r, 30))
      })
      expect(host.textContent).toContain('Detected models')

      // Configure Option 2 (Backup) with Groq at the same time
      const opt2Btn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Option 2'))
      expect(opt2Btn).toBeTruthy()
      await act(async () => { opt2Btn.click() })
      const groqBtn = [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Groq')
      await act(async () => { groqBtn.click() })
      const keyInput2 = host.querySelector('input[type="password"][aria-label="API Key"]')
      await act(async () => {
        setter.call(keyInput2, 'gsk_backup_friend_key')
        keyInput2.dispatchEvent(new Event('input', { bubbles: true }))
        keyInput2.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const saveBtn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Save Coach config'))
      await act(async () => { saveBtn.click() })

      const saved = JSON.parse(localStorage.getItem('ironvault_coach_cfg') || '{}')
      expect(saved.provider).toBe('gemini')
      expect(saved.apiKey).toContain('AIzaBrowserFriendKey')
      expect(saved.backup.provider).toBe('compatible')
      expect(saved.backup.baseUrl).toBe('https://api.groq.com/openai/v1')
      expect(saved.backup.apiKey).toBe('gsk_backup_friend_key')

      // Now mount Coach in Guest mode (both Option 1 & Option 2 switcher pills visible)
      await act(async () => {
        root.render(<MemoryRouter><Coach /></MemoryRouter>)
      })
      expect(host.textContent).toContain('1: Google Gemini')
      expect(host.textContent).toContain('2: Groq')
      expect(host.querySelector('input[placeholder*="Ask"]')).toBeTruthy()
      const chatInput = host.querySelector('input[placeholder*="Ask"]')
      await act(async () => {
        setter.call(chatInput, 'How long should I rest?')
        chatInput.dispatchEvent(new Event('input', { bubbles: true }))
        chatInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await act(async () => {
        chatInput.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
        await new Promise(r => setTimeout(r, 40))
      })
      expect(host.textContent).toContain('Focus on progressive overload and 2 min rest.')

      // Simulate Option 1 quota error -> Coach automatically falls back to Option 2 (Groq)
      failGemini = true
      await act(async () => {
        setter.call(chatInput, 'Backup question?')
        chatInput.dispatchEvent(new Event('input', { bubbles: true }))
        chatInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await act(async () => {
        chatInput.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
        await new Promise(r => setTimeout(r, 40))
      })
      expect(host.textContent).toContain('Backup Groq answered cleanly!')
      expect(host.textContent).toContain('Google Gemini unavailable')
      failGemini = false

      // Trigger Build Plan chip and apply into Vault
      const beforeRoutines = useStore.getState().S.routines.length
      const buildChip = [...host.querySelectorAll('button')].find(b => b.textContent.includes('5-day PPL'))
      await act(async () => {
        buildChip.click()
        await new Promise(r => setTimeout(r, 40))
      })
      const applyBtn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Apply Plan to Vault'))
      expect(applyBtn).toBeTruthy()
      await act(async () => { applyBtn.click() })
      expect(useStore.getState().S.routines.length).toBe(beforeRoutines + 4)
      expect(useStore.getState().S.routines.some(r => r.name === 'AI Push')).toBe(true)

      // Personal BYO keys on Gemini/Groq/OpenRouter stay direct-from-device even when signed in to a shared server
      const { shouldUseServerProxy, canRunDirectlyInBrowser } = await import('../src/lib/coach-config.js')
      expect(shouldUseServerProxy({ user: { id: 'u1' }, cfg: { provider: '', model: '', baseUrl: '', apiKey: '' } })).toBe(true)
      expect(shouldUseServerProxy({ user: { id: 'u1' }, cfg: { provider: 'gemini', apiKey: 'AIza123' } })).toBe(false)
      expect(shouldUseServerProxy({ user: { id: 'u1' }, cfg: { provider: 'openrouter', apiKey: 'sk-or-1' } })).toBe(false)
      expect(shouldUseServerProxy({ user: { id: 'u1' }, cfg: { provider: 'compatible', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk_1' } })).toBe(false)
      expect(canRunDirectlyInBrowser({ provider: 'compatible', baseUrl: 'https://api.groq.com/openai/v1', apiKey: '' })).toBe(false)
      expect(canRunDirectlyInBrowser({ provider: 'compatible', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk_1' })).toBe(true)
    } finally {
      globalThis.fetch = origFetch
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
