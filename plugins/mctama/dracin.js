import axios from 'axios'

let handler = async (m, { conn, text, usedPrefix, command, RaplyGwe }) => {
    let isDracin = command === 'dracin'
    let voice = 'laki'
    let teks = text

    if (!isDracin && text) {
        let split = text.split(' ')
        let first = split[0].toLowerCase()
        if (['laki', 'cewe', 'cewek', 'perempuan', 'pria', 'cowok'].includes(first)) {
            voice = first === 'cewe' || first === 'cewek' || first === 'perempuan' ? 'perempuan' : 'laki'
            teks = split.slice(1).join(' ')
        }
    }
    if (isDracin) voice = 'laki'

    if (!teks) return RaplyGwe(`Kirim teks nya bung!\n\nContoh:\n*${usedPrefix}dracin* Halo tod ngentod`)
    if (teks.length > 500) return RaplyGwe('Teks kepanjangan bung, max 500 karakter!')

    await m.react('🎙️').catch(() => {})

    try {
        let url = `https://api.kyzzz.xyz/api/audio/tts-id?text=${encodeURIComponent(teks)}&voice=${voice}&apikey=kyzz97028012909957`

        let res = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 60000,
            headers: { 'User-Agent': 'Mozilla/5.0' }
        })

        let audio = Buffer.from(res.data)
        console.log('[DRACIN] ukuran audio:', audio.length, 'byte | head:', audio.slice(0, 10).toString())

        let head = audio.slice(0, 20).toString()
        if (head.includes('<html') || head.includes('{"status') || audio.length < 5000) {
            throw new Error('API ngasih error, bukan audio. Cek apikey / limit.')
        }

        // KIRIM SEBAGAI MP3 BIASA, JANGAN PTT, JANGAN CONVERT
        await conn.sendMessage(m.chat, {
            audio: audio,
            mimetype: 'audio/mpeg',
            ptt: false,
            fileName: 'dracin.mp3'
        }, { quoted: m })

        await m.react('✅').catch(() => {})
    } catch (e) {
        console.error('[dracin mctama]', e.message)
        await m.react('❌').catch(() => {})
        await RaplyGwe(`Gagal bikin suara bung!\n${e.message}`)
    }
}

handler.help = ['tts <teks>', 'dracin <teks>']
handler.tags = ['mctama']
handler.command = /^(tts|tts-id|dracin)$/i

export default handler
