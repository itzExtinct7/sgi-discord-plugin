# Steam Discord Presence

Shows what you're currently idling in Steam Game Idler on your Discord profile.

### What it does
- Shows your current game on Discord.
- Rotates between games when you're idling more than one.
- Displays session details and your total game count.
- Lets you customise the activity type and status text.

### What you need
- Steam Game Idler 6.7.2 or newer.
- Discord desktop app running on the same computer.
- Steam signed in through Steam Game Idler.

Add your Discord Application ID in the plugin settings, then enable **Discord Rich Presence**. Create your own application in the Discord Developer Portal and copy its Application ID from **General Information**.

### Permissions
- `discord-status`: updates and clears your Discord Rich Presence.
- `steam:Player`: reads your Steam player and idling session information.

The plugin uses Steam game artwork from Steam's CDN for the Discord activity image.
