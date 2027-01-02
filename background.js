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
let lastError = ''
let updateInFlight = false
let updateRequested = false
let updateTimer = null
let rotationTimer = null

function cleanText(value, max = 128) {
  return String(value ?? '').trim().slice(0, max)
}

function isValidApplicationId(value) {
  // Discord application IDs are numeric snowflakes.
  return /^\d{17,20}$/.test(String(value ?? '').trim())
}

async function setPluginStatus(message, running = false) {
  try {
    await sgi.ui.setRunning(running)
    await sgi.ui.setStatus(message)
  } catch (error) {
    console.error('[Discord Presence] Could not update SGI plugin status:', error)
  }
}

async function refreshGames() {
  try {
    const games = await sgi.games.list()
    gameCache = Array.isArray(games) ? games : []
  } catch (error) {
    console.error('[Discord Presence] Could not load Steam games:', error)
    gameCache = []
  }
}

async function getIdling() {
  try {
    const result = await sgi.idle.get()
    const ids = Array.isArray(result?.idling)
      ? result.idling.map(Number).filter(id => Number.isSafeInteger(id) && id > 0)
      : []
    return { ids: [...new Set(ids)], paused: Boolean(result?.paused), error: '' }
  } catch (error) {
    console.error('[Discord Presence] Could not read idling games:', error)
    return { ids: [], paused: false, error: cleanText(error?.message || 'Could not read the SGI idling queue.', 160) }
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

async function clearPresence(statusMessage = 'Not showing a Discord status') {
  try {
    await sgi.discord.clearStatus()
  } catch (error) {
    // Clearing can fail when Discord is already unavailable; still reset SGI's local state.
    console.warn('[Discord Presence] Could not clear Discord status:', error)
  }
  currentIds = []
  rotationIndex = 0
  lastSignature = ''
  await setPluginStatus(statusMessage, false)
}

async function performPresenceUpdate() {
  lastError = ''

  if (!settings.enabled) {
    await clearPresence('Discord Rich Presence is disabled')
    return
  }

  let appId = ''
  try {
    appId = String(await sgi.settings.get('discordApp') ?? '').trim()
  } catch (error) {
    lastError = cleanText(error?.message || 'Could not read the Discord Application ID.', 160)
    console.error('[Discord Presence] Could not read Discord Application ID:', error)
    await clearPresence('Could not read Discord Application ID')
    return
  }

  if (!appId) {
    await clearPresence('Add your Discord Application ID in plugin settings')
    return
  }

  if (!isValidApplicationId(appId)) {
    lastError = 'The Discord Application ID must be a valid numeric application ID.'
    await clearPresence('Invalid Discord Application ID · Check plugin settings')
    return
  }

  settings.discordApp = appId
  const { ids, paused, error: idleError } = await getIdling()

  if (idleError) {
    lastError = idleError
    await clearPresence('Could not read Steam idling state · Check SGI')
    return
  }

  const uniqueIds = ids
  const signature = `${uniqueIds.slice().sort((a, b) => a - b).join(',')}|${paused}`

  if (signature !== lastSignature) {
    currentIds = uniqueIds
    rotationIndex = 0
    if (uniqueIds.length) sessionStartedAt = Date.now()
    lastSignature = signature
  }

  if (!uniqueIds.length) {
    await clearPresence('Waiting for Steam games to idle')
    return
  }

  const game = getGame(uniqueIds[settings.rotateGames ? rotationIndex % uniqueIds.length : 0])
  const countText = `${uniqueIds.length} game${uniqueIds.length === 1 ? '' : 's'} idling`
  const status = paused
    ? {
        appId,
        type: settings.activityType || 'playing',
        details: 'Steam idling paused',
        state: 'Steam is active on another device',
        startedAt: sessionStartedAt,
        shortText: settings.shortText || 'details'
      }
    : {
        appId,
        type: settings.activityType || 'playing',
        details: cleanText(game.name),
        state: cleanText(settings.customState) || (settings.showGameCount ? countText : 'Steam Game Idler session'),
        startedAt: sessionStartedAt,
        large: { image: buildArtwork(game), text: cleanText(game.name) },
        shortText: settings.shortText || 'details'
      }

  try {
    const visible = await sgi.discord.setStatus(status)
    discordConnected = Boolean(visible)
    await setPluginStatus(
      visible
        ? (paused ? 'Discord presence is live · Paused' : `Discord presence is live · ${game.name}`)
        : 'Waiting for Discord desktop',
      true
    )
  } catch (error) {
    lastError = cleanText(error?.message || 'Discord rejected the presence update.', 160)
    await setPluginStatus(`Discord error: ${lastError}`, false)
    console.error('[Discord Presence] setStatus failed:', error)
  }
}

async function updatePresence() {
  if (updateInFlight) {
    updateRequested = true
    return
  }

  updateInFlight = true
  try {
    do {
      updateRequested = false
      await performPresenceUpdate()
    } while (updateRequested)
  } finally {
    updateInFlight = false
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
  const { ids, paused, error } = await getIdling()
  const games = ids.map(getGame).map(game => ({ appId: game.appId, name: game.name }))
  const activeIndex = settings.rotateGames && games.length ? rotationIndex % games.length : 0
  return {
    enabled: Boolean(settings.enabled),
    discordAppConfigured: Boolean(String(settings.discordApp || '').trim()),
    discordAppValid: isValidApplicationId(settings.discordApp),
    paused,
    connected: discordConnected,
    games,
    activeGame: games[activeIndex] || null,
    startedAt: sessionStartedAt,
    settings: { ...settings },
    error: lastError || error || ''
  }
})

sgi.ui.handle('refresh-presence', async () => {
  await refreshGames()
  await updatePresence()
  return { ok: true }
})

sgi.ui.handle('clear-presence', async () => {
  await clearPresence('Presence manually cleared')
  return { ok: true }
})

sgi.on('settings-changed', async next => {
  settings = { ...DEFAULTS, ...settings, ...(next || {}) }
  await updatePresence()
})

sgi.on('idle-changed', async () => {
  await refreshGames()
  await updatePresence()
})

sgi.on('idle-stopped', async () => {
  await updatePresence()
})

sgi.on('discord-connected', async () => {
  discordConnected = true
  await updatePresence()
})

sgi.on('discord-disconnected', async () => {
  discordConnected = false
  await setPluginStatus('Discord desktop is closed', false)
})

sgi.on('stopping', async () => {
  if (updateTimer) clearInterval(updateTimer)
  if (rotationTimer) clearInterval(rotationTimer)
  updateTimer = null
  rotationTimer = null
  try {
    await sgi.discord.clearStatus()
  } catch (error) {
    console.warn('[Discord Presence] Could not clear status while stopping:', error)
  }
})

await loadSettings()
await refreshGames()
await updatePresence()

updateTimer = setInterval(() => updatePresence(), 15000)
rotationTimer = setInterval(() => {
  if (settings.enabled && settings.rotateGames && currentIds.length > 1) {
    rotationIndex = (rotationIndex + 1) % currentIds.length
    updatePresence()
  }
}, 20000)
