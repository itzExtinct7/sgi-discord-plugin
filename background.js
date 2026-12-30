const DEFAULTS = {
  enabled: true,
  rotateGames: true,
  showGameCount: true,
  activityType: 'playing',
  shortText: 'details',
  customState: '',
  discordApp: ''
}

let settings = { ...DEFAULTS }
let gameCache = []
let currentIds = []
let sessionStartedAt = Date.now()
let rotationIndex = 0
let lastSignature = ''
let discordConnected = false
const discordAppNameCache = new Map()

async function getDiscordApplicationName(appId) {
  const id = String(appId || '').trim()
  if (!/^\d{17,20}$/.test(id)) return null
  if (discordAppNameCache.has(id)) return discordAppNameCache.get(id)

  try {
    const response = await fetch(`https://discord.com/api/v10/oauth2/applications/${id}/rpc`)
    if (!response.ok) throw new Error(`Discord returned HTTP ${response.status}`)
    const application = await response.json()
    const name = cleanText(application?.name, 100)
    discordAppNameCache.set(id, name || null)
    return name || null
  } catch (error) {
    console.warn('[Discord Presence] Could not resolve application name:', error)
    discordAppNameCache.set(id, null)
    return null
  }
}

function cleanText(value, max = 128) {
  return String(value ?? '').trim().slice(0, max)
}

async function refreshGames() {
  try {
    gameCache = await sgi.games.list()
  } catch (error) {
    console.error('[Discord Presence] Could not load Steam games:', error)
    gameCache = []
  }
}

async function getIdling() {
  try {
    const result = await sgi.idle.get()
    const ids = Array.isArray(result?.idling) ? result.idling.map(Number) : []
    return { ids, paused: Boolean(result?.paused) }
  } catch (error) {
    console.error('[Discord Presence] Could not read idling games:', error)
    return { ids: [], paused: false }
  }
}

function getGame(appId) {
  return gameCache.find(game => Number(game.appId) === Number(appId)) || {
    appId: Number(appId),
    name: `Steam App ${appId}`
  }
}

function buildArtwork(game) {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${Number(game.appId)}/header.jpg`
}

async function clearPresence() {
  try {
    await sgi.discord.clearStatus()
  } catch (error) {
    console.error('[Discord Presence] Could not clear status:', error)
  }
  await sgi.ui.setRunning(false)
  await sgi.ui.setStatus('Not showing a Discord status')
  lastSignature = ''
  discordConnected = false
}

async function updatePresence() {
  if (!settings.enabled) {
    await clearPresence()
    return
  }

  let appId = ''
  try {
    appId = String(await sgi.settings.get('discordApp') ?? '').trim()
  } catch (error) {
    console.error('[Discord Presence] Could not read Discord Application ID:', error)
  }

  if (!appId) {
    await clearPresence()
    await sgi.ui.setStatus('Add your Discord Application ID in plugin settings')
    return
  }
  settings.discordApp = appId

  const { ids, paused } = await getIdling()
  const uniqueIds = [...new Set(ids)].filter(Number.isFinite)
  const signature = `${uniqueIds.slice().sort((a, b) => a - b).join(',')}|${paused}`

  if (signature !== lastSignature) {
    currentIds = uniqueIds
    rotationIndex = 0
    sessionStartedAt = Date.now()
    lastSignature = signature
  }

  if (!uniqueIds.length) {
    await clearPresence()
    await sgi.ui.setStatus('Waiting for Steam games to idle')
    return
  }

  if (paused) {
    const status = {
      appId,
      type: settings.activityType || 'playing',
      details: 'Steam idling paused',
      state: 'Steam is active on another device',
      startedAt: sessionStartedAt,
      shortText: settings.shortText || 'details'
    }
    try {
      const visible = await sgi.discord.setStatus(status)
      discordConnected = Boolean(visible)
      await sgi.ui.setRunning(true)
      await sgi.ui.setStatus(visible ? 'Discord presence is live · Paused' : 'Waiting for Discord desktop')
    } catch (error) {
      await sgi.ui.setStatus(`Discord error: ${cleanText(error.message, 90)}`)
      console.error('[Discord Presence] setStatus failed:', error)
    }
    return
  }

  const index = settings.rotateGames ? rotationIndex % uniqueIds.length : 0
  const game = getGame(uniqueIds[index])
  const countText = `${uniqueIds.length} game${uniqueIds.length === 1 ? '' : 's'} idling`
  const state = cleanText(settings.customState) || (settings.showGameCount ? countText : 'Steam Game Idler session')
  const status = {
    appId,
    type: settings.activityType || 'playing',
    details: cleanText(game.name),
    state,
    startedAt: sessionStartedAt,
    large: { image: buildArtwork(game), text: cleanText(game.name) },
    shortText: settings.shortText || 'details'
  }

  try {
    const visible = await sgi.discord.setStatus(status)
    discordConnected = Boolean(visible)
    await sgi.ui.setRunning(true)
    await sgi.ui.setStatus(visible ? `Discord presence is live · ${game.name}` : `Waiting for Discord desktop · ${game.name}`)
  } catch (error) {
    await sgi.ui.setRunning(false)
    await sgi.ui.setStatus(`Discord error: ${cleanText(error.message, 90)}`)
    console.error('[Discord Presence] setStatus failed:', error)
  }
}

async function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...(await sgi.settings.all()) }
  } catch (error) {
    console.error('[Discord Presence] Could not load settings:', error)
    settings = { ...DEFAULTS }
  }
}

sgi.ui.handle('get-presence-state', async () => {
  const { ids, paused } = await getIdling()
  const games = ids.map(getGame).map(game => ({ appId: game.appId, name: game.name }))
  const activeIndex = settings.rotateGames && games.length ? rotationIndex % games.length : 0
  return {
    enabled: Boolean(settings.enabled),
    discordAppConfigured: Boolean(String(settings.discordApp || '').trim()),
    discordAppName: await getDiscordApplicationName(settings.discordApp),
    paused,
    connected: discordConnected,
    games,
    activeGame: games[activeIndex] || null,
    startedAt: sessionStartedAt,
    settings
  }
})

sgi.ui.handle('refresh-presence', async () => {
  await refreshGames()
  await updatePresence()
  return { ok: true }
})

sgi.ui.handle('clear-presence', async () => {
  await clearPresence()
  return { ok: true }
})

sgi.on('settings-changed', async next => {
  settings = { ...DEFAULTS, ...settings, ...next }
  await updatePresence()
})

sgi.on('idle-changed', async () => {
  await refreshGames()
  await updatePresence()
})

sgi.on('idle-stopped', async () => {
  await updatePresence()
})

sgi.on('discord-connected', () => {
  discordConnected = true
  updatePresence()
})

sgi.on('discord-disconnected', () => {
  discordConnected = false
  sgi.ui.setStatus('Discord desktop is closed')
})

sgi.on('stopping', async () => {
  try { await sgi.discord.clearStatus() } catch {}
})

await loadSettings()
await refreshGames()
await updatePresence()

setInterval(() => updatePresence(), 15000)
setInterval(() => {
  if (settings.enabled && settings.rotateGames && currentIds.length > 1) {
    rotationIndex = (rotationIndex + 1) % currentIds.length
    updatePresence()
  }
}, 20000)
