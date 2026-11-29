import axios from 'axios'
import config from '../../config.js'
import { toAudio } from '../../lib/converter.js'

let handler = async (m, { conn, text, usedPrefix, command, RaplyGwe }) => {
    if (!text) return RaplyGwe(`Kirim judul lagu!\nContoh: *${usedPrefix + command}* Cikadap`)
    if (text.length > 100) return RaplyGwe('Judul kepanjangan anjing, max 100 karakter!')

    await m.react('⌛').catch(() => {})

    // Coba API 1, kalo gagal loncat ke API 2
    let res = null
    let lastError = null

    const apis = [
        async () => {
            const { data } = await axios.get('https://api.ikyyxd.my.id/search/ytplayv2', { params: { q: text }, timeout: 60000 })
            if (!data?.status || !data?.result?.audio?.url) throw new Error('ikyyxd kosong')
            return data.result
        },
        async () => {
            const { data } = await axios.get('https://api.vreden.my.id/api/ytplay', { params: { query: text }, timeout: 60000 })
            let r = data?.result || data?.data
            if (!r?.download?.url && !r?.audio?.url) throw new Error('vreden kosong')
            return {
                title: r.title,
                duration: r.duration,
                source: r.url || r.source,
                thumbnail: r.thumbnail || r.thumb,
                audio: { url: r.download?.url || r.audio?.url, type: 'mp3' }
            }
        }
    ]

    for (let fn of apis) {
        try {
            res = await fn()
            break
        } catch (e) {
            lastError = e
            console.error('[play] API gagal, coba cadangan:', e.message)
            continue
        }
    }

    if (!res?.audio?.url) {
        await m.react('❌').catch(() => {})
        return RaplyGwe(`*Lagu tidak ditemukan!* ☹️\nAPI lagi down semua, coba lagi 1 menit lagi.`)
    }

    try {
        const sec = Number(res.duration) || 0
        const durasi = sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : res.duration || '0:00'

        // Thumbnail - kalo gagal, skip aja, jangan bikin play gagal total
        try {
            if (res.thumbnail) {
                await conn.sendMessage(m.chat, {
                    image: { url: res.thumbnail },
                    caption: `「 *YOUTUBE PLAY* 」\n└╼ Title : ${res.title}\n└╼ Duration : ${durasi}\n└╼ URL Video : ${res.source}\n└╼ Powered By : TAMA-ID`,
                    contextInfo: {
                        isForwarded: true,
                        forwardedNewsletterMessageInfo: {
                            newsletterJid: config.saluranId,
                            newsletterName: config.saluranName,
                            serverMessageId: 127
                        }
                    }
                }, { quoted: m })
            }
        } catch {}

        const file = await axios.get(res.audio.url, {
            responseType: 'arraybuffer',
            timeout: 180000,
            maxContentLength: 30 * 1024 * 1024, // Gua naikin jadi 30MB, tadi 20MB kekecilan
            headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36' }
        })

        let audio = Buffer.from(file.data)
        if (!audio.length) throw new Error('File audio kosong')

        try {
            audio = await toAudio(audio, res.audio.type || 'mp3')
        } catch {}

        const cleanName = String(res.title || 'audio').replace(/[\\/:*?"<>|]/g, '').slice(0, 80)

        await conn.sendMessage(m.chat, {
            audio,
            mimetype: 'audio/mpeg',
            fileName: `${cleanName}.mp3`,
            ptt: false
        }, { quoted: m })

        await m.react('✅').catch(() => {})
    } catch (e) {
        await m.react('❌').catch(() => {})
        console.error('[play TAMA-ID]', e.message, lastError?.message)
        await RaplyGwe(`Terjadi kesalahan, coba lagi anjing!\nError: ${e.message}`)
    }
}

handler.help = ['play <judul>']
handler.tags = ['search']
handler.command = /^(play|ytplay)$/i

export default handler
