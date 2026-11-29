import axios from 'axios'
import { toAudio } from '../../lib/converter.js'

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

        // CEK: Kalo API ngasih HTML error, bukan audio, jangan dikirim!
        // HTML error itu biasanya mulai dari "<" atau "{"
        let head = audio.slice(0, 20).toString()
        if (head.includes('<html') || head.includes('{"status') || audio.length < 5000) {
            throw new Error('API ngasih error, bukan audio. Apikey lu mungkin abis / limit.')
        }

        // INI KUNCINYA: Convert MP3 -> OPUS biar bisa jadi VN
        try {
            audio = await toAudio(audio, 'mp3')
        } catch (e) {
            console.log('Convert gagal, kirim mentah:', e.message)
        }

        await conn.sendMessage(m.chat, {
            audio,
            mimetype: 'audio/ogg; codecs=opus', // WAJIB opus kalo ptt: true
            ptt: true,
            fileName: 'dracin.opus'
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
