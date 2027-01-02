const $ = id => document.getElementById(id)
let state = null
let refreshInterval = null
let clockInterval = null
let sessionStartedAt = null
let refreshInFlight = false
let refreshQueued = false

function setLive(connected, text, tone = '') {
  const badge = $('liveBadge')
  badge.classList.remove('success', 'warning', 'danger')
  if (tone) badge.classList.add(tone)
  $('liveText').textContent = text || (connected ? 'LIVE ON DISCORD' : 'NOT CONNECTED')
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
}

function formatElapsed(startedAt) {
  if (!startedAt) return 'Waiting for a session'
  const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  return hours ? `${hours}h ${minutes}m ${secs}s` : `${minutes}m ${secs}s`
}

function renderGames(games) {
  $('gameCount').textContent = games.length
  $('queueChip').textContent = `${games.length} GAME${games.length === 1 ? '' : 'S'}`
  $('queueSummary').textContent = `${games.length} game${games.length === 1 ? '' : 's'} in queue`
  if (!games.length) {
    $('gamesList').innerHTML = '<div class="sgi-empty">No games are currently idling. Start an idling session and the queue will appear here.</div>'
    return
  }
  $('gamesList').innerHTML = games.map(game => `
    <div class="game-row">
      <div class="game-thumb" style="background-image:url('https://cdn.cloudflare.steamstatic.com/steam/apps/${Number(game.appId)}/header.jpg')"></div>
      <div class="game-info"><strong>${escapeHtml(game.name)}</strong><small>Steam App ID ${Number(game.appId)}</small></div>
      <span class="game-state">● IDLING</span>
    </div>`).join('')
}

function render(data) {
  state = data
  const settings = data.settings || {}
  const games = Array.isArray(data.games) ? data.games : []
  const activeGame = data.activeGame || games[0] || null
  renderGames(games)
  sessionStartedAt = data.startedAt || null
  $('previewApp').textContent = 'Discord application'

  $('enabledToggle').checked = Boolean(settings.enabled)
  $('rotateToggle').checked = Boolean(settings.rotateGames)
  $('countToggle').checked = Boolean(settings.showGameCount)
  $('presenceState').textContent = settings.enabled ? 'Enabled' : 'Disabled'
  $('discordState').textContent = data.connected ? 'Connected' : 'Offline'
  $('discordHint').textContent = data.connected ? 'Presence is being sent' : 'Open Discord desktop'
  $('sessionTimer').textContent = formatElapsed(sessionStartedAt)
  $('previewTimer').textContent = formatElapsed(sessionStartedAt)
  $('previewType').textContent = (settings.activityType || 'playing').replace(/^./, c => c.toUpperCase())

  if (!settings.enabled) {
    $('heroTitle').textContent = 'Presence is disabled'
    $('heroSubtitle').textContent = 'Turn it back on to show your Steam idling session on Discord.'
    $('previewGame').textContent = 'Presence disabled'
    $('previewState').textContent = 'Enable Discord Rich Presence'
    $('gameArt').style.backgroundImage = ''
    $('gameArt').innerHTML = '<span>SGI</span>'
    setLive(false, 'DISABLED', 'warning')
  } else if (!data.discordAppConfigured) {
    $('heroTitle').textContent = 'Add your Discord Application ID'
    $('heroSubtitle').textContent = 'Open plugin Settings and paste the Application ID from your Discord Developer Portal application.'
    $('previewGame').textContent = 'Discord app not configured'
    $('previewState').textContent = 'Add your Application ID in plugin Settings'
    $('gameArt').style.backgroundImage = ''
    $('gameArt').innerHTML = '<span>SETUP</span>'
    setLive(false, 'SETUP REQUIRED', 'warning')
  } else if (data.discordAppConfigured && data.discordAppValid === false) {
    $('heroTitle').textContent = 'Check your Discord Application ID'
    $('heroSubtitle').textContent = data.error || 'The Application ID should be copied from your Discord Developer Portal application.'
    $('previewGame').textContent = 'Invalid Application ID'
    $('previewState').textContent = 'Update the ID in plugin Settings'
    $('gameArt').style.backgroundImage = ''
    $('gameArt').innerHTML = '<span>SETUP</span>'
    setLive(false, 'INVALID APP ID', 'danger')
  } else if (data.error) {
    $('heroTitle').textContent = 'Unable to read Steam idling state'
    $('heroSubtitle').textContent = data.error
    $('previewGame').textContent = 'Steam state unavailable'
    $('previewState').textContent = 'Check SGI and try refreshing'
    $('gameArt').style.backgroundImage = ''
    $('gameArt').innerHTML = '<span>ERROR</span>'
    setLive(false, 'STEAM STATE ERROR', 'danger')
  } else if (data.paused) {
    $('heroTitle').textContent = 'Steam idling paused'
    $('heroSubtitle').textContent = 'Steam is active on another device. Discord will show the paused state.'
    $('previewGame').textContent = 'Steam idling paused'
    $('previewState').textContent = 'Steam is active on another device'
    $('gameArt').style.backgroundImage = ''
    $('gameArt').innerHTML = '<span>PAUSED</span>'
    setLive(data.connected, data.connected ? 'PAUSED ON DISCORD' : 'WAITING FOR DISCORD', data.connected ? 'success' : 'warning')
  } else if (activeGame) {
    $('heroTitle').textContent = activeGame.name
    $('heroSubtitle').textContent = `${games.length} Steam game${games.length === 1 ? '' : 's'} currently idling. The displayed game updates automatically.`
    $('previewGame').textContent = activeGame.name
    $('previewState').textContent = settings.customState || `${games.length} game${games.length === 1 ? '' : 's'} idling`
    $('gameArt').style.backgroundImage = `url('https://cdn.cloudflare.steamstatic.com/steam/apps/${Number(activeGame.appId)}/header.jpg')`
    $('gameArt').innerHTML = ''
    setLive(data.connected, data.connected ? 'LIVE ON DISCORD' : 'WAITING FOR DISCORD', data.connected ? 'success' : 'warning')
  } else {
    $('heroTitle').textContent = 'Waiting for Steam'
    $('heroSubtitle').textContent = 'Start idling a game in Steam Game Idler. Your Discord status will update automatically.'
    $('previewGame').textContent = 'Waiting for game'
    $('previewState').textContent = 'No active idling session'
    $('gameArt').style.backgroundImage = ''
    $('gameArt').innerHTML = '<span>SGI</span>'
    setLive(false, 'READY · NO ACTIVE SESSION', 'warning')
  }
}

async function refresh() {
  if (refreshInFlight) {
    refreshQueued = true
    return
  }

  refreshInFlight = true
  try {
    do {
      refreshQueued = false
      const data = await sgi.background.call('get-presence-state')
      render(data)
    } while (refreshQueued)
  } catch (error) {
    $('heroTitle').textContent = 'Could not load plugin state'
    $('heroSubtitle').textContent = error?.message || 'Try restarting the plugin.'
    setLive(false, 'PLUGIN ERROR', 'danger')
  } finally {
    refreshInFlight = false
  }
}

async function save(key, value) {
  try {
    await sgi.settings.set(key, value)
    await refresh()
  } catch (error) {
    console.error('[Discord Presence] Could not save setting:', error)
  }
}

$('enabledToggle').addEventListener('change', event => save('enabled', event.target.checked))
$('rotateToggle').addEventListener('change', event => save('rotateGames', event.target.checked))
$('countToggle').addEventListener('change', event => save('showGameCount', event.target.checked))

$('refreshBtn').addEventListener('click', async () => {
  $('refreshBtn').disabled = true
  $('refreshBtn').innerHTML = '<i class="sgi-spinner"></i> Refreshing'
  try {
    await sgi.background.call('refresh-presence')
  } catch (error) {
    console.error('[Discord Presence] Refresh failed:', error)
  } finally {
    $('refreshBtn').disabled = false
    $('refreshBtn').innerHTML = '<i class="sgi-icon-refresh"></i> Refresh status'
    await refresh()
  }
})

$('clearBtn').addEventListener('click', async () => {
  try {
    await sgi.background.call('clear-presence')
    setLive(false, 'CLEARED', 'warning')
    $('discordHint').textContent = 'Manually cleared'
  } catch (error) {
    setLive(false, 'COULD NOT CLEAR', 'danger')
  }
})

sgi.on('idle-changed', refresh)
sgi.on('discord-connected', refresh)
sgi.on('discord-disconnected', refresh)
sgi.on('settings-changed', refresh)
refresh()
refreshInterval = setInterval(refresh, 10000)
clockInterval = setInterval(() => {
  if (sessionStartedAt) {
    $('sessionTimer').textContent = formatElapsed(sessionStartedAt)
    $('previewTimer').textContent = formatElapsed(sessionStartedAt)
  }
}, 1000)

window.addEventListener('pagehide', () => {
  if (refreshInterval) clearInterval(refreshInterval)
  if (clockInterval) clearInterval(clockInterval)
  refreshInterval = null
  clockInterval = null
})
