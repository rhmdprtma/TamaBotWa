// Plugin GhostMode - TAMAYANA
// by Rahmad Pratama
// Taruh di: plugins/mctama/ghostmode.js
// Perintah: .ghostmode on / .ghostmode off

let handler = async (m, { conn, args, usedPrefix, command }) => {
    // Cuma owner yang boleh nyalain, biar member gak iseng
    if (!m.isOwner) return m.reply(`Maaf @${m.sender.split('@')[0]}, cuma owner yang bisa pake GhostMode.`, null, { mentions: [m.sender] })

    let setting = global.db.data.settings[conn.user.jid]
    if (!setting) {
        global.db.data.settings[conn.user.jid] = {}
        setting = global.db.data.settings[conn.user.jid]
    }

    // Kalau cuma ketik .ghostmode doang, kasih tau statusnya
    if (!args[0]) {
        let status = setting.ghostmode ? 'ON ✅ (Centang 1)' : 'OFF ❌ (Normal)'
        return m.reply(`*TAMAYANA GhostMode*\n\nStatus sekarang: ${status}\n\nCara pake:\n• ${usedPrefix}ghostmode on - Aktifin mode centang 1\n• ${usedPrefix}ghostmode off - Matiin, balik normal`)
    }

    let mode = args[0].toLowerCase()

    if (mode === 'on') {
        if (setting.ghostmode) return m.reply('GhostMode udah ON dari tadi bung.')
        setting.ghostmode = true
        m.reply(`*TAMAYANA GhostMode ON ✅*\n\nSekarang orang yang chat lu cuma liat centang 1.\nOrang ngira lu gak aktif, padahal lu aktif & bisa bales.`)
    } else if (mode === 'off') {
        if (!setting.ghostmode) return m.reply('GhostMode udah OFF dari tadi bung.')
        setting.ghostmode = false
        m.reply(`*TAMAYANA GhostMode OFF ❌*\n\nBalik normal, centang 2 jalan lagi.`)
    } else {
        m.reply(`Perintahnya salah bung.\nPake: ${usedPrefix}ghostmode on / ${usedPrefix}ghostmode off`)
    }
}

handler.help = ['ghostmode on', 'ghostmode off']
handler.tags = ['mctama']
handler.command = /^(ghostmode)$/i
handler.owner = true // biar cuma owner

module.exports = handler
