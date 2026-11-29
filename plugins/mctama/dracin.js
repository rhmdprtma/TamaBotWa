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

    if (!teks) return RaplyGwe(`Kirim teks nya bung!\n\nContoh:\n*${usedPrefix}tts* Halo semuanya, selamat datang di Pontianak\n*${usedPrefix}tts cewe* Halo aku cewe cantik\n*${usedPrefix}dracin* Halo semuanya, kali ini mimin akan membahas orang terganteng di dunia yaitu Rahmad Pratama`)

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
        if (!audio.length || audio.length < 1000) throw new Error('Audio kosong dari API')

        await conn.sendMessage(m.chat, {
            audio,
            mimetype: 'audio/mpeg',
            fileName: 'tts.mp3',
            ptt: true
        }, { quoted: m })

        await m.react('✅').catch(() => {})
    } catch (e) {
        console.error('[tts mctama]', e.message)
        await m.react('❌').catch(() => {})
        await RaplyGwe(`Gagal bikin suara bung!\nAPI nya lagi down atau apikey nya abis.\nError: ${e.message}`)
    }
}

handler.help = ['tts <teks>', 'dracin <teks>']
handler.tags = ['mctama']
handler.command = /^(tts|tts-id|dracin)$/i

export default handler
