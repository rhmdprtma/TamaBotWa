import axios from 'axios'

let handler = async (m, { conn, text, usedPrefix, command, RaplyGwe }) => {
    let voice = 'laki'
    let teks = text

    if (command !== 'dracin' && text) {
        let split = text.split(' ')
        let first = split[0].toLowerCase()
        if (['laki', 'cewe', 'cewek', 'perempuan'].includes(first)) {
            voice = first === 'cewe' || first === 'cewek' || first === 'perempuan' ? 'perempuan' : 'laki'
            teks = split.slice(1).join(' ')
        }
    }

    if (!teks) return RaplyGwe(`Kirim teks nya bung!\nContoh: *${usedPrefix}dracin* halo tod ngentod`)
    if (teks.length > 500) return RaplyGwe('Kepanjangan bung, max 500!')

    await m.react('🎙️').catch(() => {})

    try {
        let url = `https://api.kyzzz.xyz/api/audio/tts-id?text=${encodeURIComponent(teks)}&voice=${voice}&apikey=kyzz97028012909957`

        // CEK DULU API NYA HIDUP APA ENGGAK, JANGAN LANGSUNG KIRIM
        let cek = await axios.head(url, { timeout: 15000 }).catch(() => null)
        console.log('[dracin] cek API:', cek?.headers['content-type'], cek?.headers['content-length'])

        // KIRIM LANGSUNG PAKE URL, JANGAN PAKE BUFFER!
        // Biar WA yang download, bukan bot lu. Ini yang bikin gak 0.01 lagi.
        await conn.sendMessage(m.chat, {
            audio: { url: url },
            mimetype: 'audio/mpeg',
            ptt: false, // JANGAN PTT DULU, biar jadi audio biasa yang langsung bisa di-play
            fileName: 'dracin.mp3'
        }, { quoted: m })

        await m.react('✅').catch(() => {})
    } catch (e) {
        console.error('[dracin]', e.message)
        await m.react('❌').catch(() => {})
        await RaplyGwe(`Gagal bung! API nya ngasih file rusak / apikey abis.\nCoba buka link ini di browser lu, kalo gak bunyi berarti API nya yang mati:\nhttps://api.kyzzz.xyz/api/audio/tts-id?text=halo&voice=laki&apikey=kyzz97028012909957`)
    }
}

handler.help = ['tts <teks>', 'dracin <teks>']
handler.tags = ['mctama']
handler.command = /^(tts|tts-id|dracin)$/i

export default handler
