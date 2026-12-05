
import { prepareWAMessageMedia, proto, downloadContentFromMessage, generateWAMessageFromContent } from '@whiskeysockets/baileys'
import { randomBytes, createHash } from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import fs from 'fs'
import path from 'path'
import os from 'os'

let ffmpegBin = 'ffmpeg'
try {
  const installer = (await import('@ffmpeg-installer/ffmpeg')).default
  if (installer.path) ffmpegBin = installer.path
} catch {}

const execFileAsync = promisify(execFile)

const MAX_DURATION = 10
const MAX_VISUAL = 10

if (!globalThis.__audioStickerSessions) {
  globalThis.__audioStickerSessions = new Map()
}
const sessions = globalThis.__audioStickerSessions

// Audio Sticker protobuf:
// StickerMessage.audioMessage -> field 26 / wire tag 210
// Message.audioStickerMessage -> field 134 / wire tag 1074

function patchProtoInstance(p) {
  const M = p?.Message
  if (!M || M.__audioStickerPatchedV4) return

  const S = M.StickerMessage

  if (S && !S.__audioStickerField26Patched) {
    const stickerEncode = S.encode

    S.encode = function (message, writer) {
      const audio = message?.audioMessage
      const hadField =
        audio && Object.prototype.hasOwnProperty.call(message, 'audioMessage')

      if (hadField) delete message.audioMessage

      let w

      try {
        w = stickerEncode.call(this, message, writer)

        if (audio) {
          if (!M.AudioMessage?.encode) {
            throw new Error('Baileys tidak menyediakan AudioMessage encoder.')
          }

          M.AudioMessage.encode(audio, w.uint32(210).fork()).ldelim()
        }

        return w
      } finally {
        if (hadField) message.audioMessage = audio
      }
    }

    const stickerFromObject = S.fromObject

    if (typeof stickerFromObject === 'function') {
      S.fromObject = function (object) {
        const msg = stickerFromObject.call(this, object)

        if (object?.audioMessage) {
          msg.audioMessage = M.AudioMessage.fromObject(object.audioMessage)
        }

        return msg
      }
    }

    S.__audioStickerField26Patched = true
  }

  const messageEncode = M.encode

  M.encode = function (message, writer) {
    const audioSticker = message?.audioStickerMessage
    const hadField =
      audioSticker &&
      Object.prototype.hasOwnProperty.call(message, 'audioStickerMessage')

    if (hadField) delete message.audioStickerMessage

    let w

    try {
      w = messageEncode.call(this, message, writer)

      if (audioSticker) {
        if (!M.FutureProofMessage?.encode) {
          throw new Error('Baileys tidak menyediakan FutureProofMessage encoder.')
        }

        M.FutureProofMessage
          .encode(audioSticker, w.uint32(1074).fork())
          .ldelim()
      }

      return w
    } finally {
      if (hadField) message.audioStickerMessage = audioSticker
    }
  }

  const messageFromObject = M.fromObject

  if (typeof messageFromObject === 'function') {
    M.fromObject = function (object) {
      const msg = messageFromObject.call(this, object)

      if (object?.audioStickerMessage) {
        msg.audioStickerMessage =
          M.FutureProofMessage.fromObject(object.audioStickerMessage)
      }

      return msg
    }
  }

  M.__audioStickerPatchedV4 = true
}

function ensurePatched() {
  if (proto) patchProtoInstance(proto)
}

function getSessionKey(m) {
  return `${m.chat}:${m.sender}`
}

function clearUserSession(key) {
  const e = sessions.get(key)
  if (e?.timer) clearTimeout(e.timer)
  sessions.delete(key)
}

function detect(m) {
  if (!m) {
    return { kind: null, mediaObj: null, dlType: null, seconds: 0 }
  }

  const mtype = m.mtype || ''
  const mediaObj = m.msg || null

  if (mtype === 'extendedTextMessage' || mtype === 'conversation' || !mtype) {
    const q =
      m.message?.extendedTextMessage?.contextInfo?.quotedMessage ||
      m.msg?.contextInfo?.quotedMessage

    if (q?.videoMessage) {
      return {
        kind: 'video',
        mediaObj: q.videoMessage,
        dlType: 'video',
        seconds: Number(q.videoMessage.seconds || 0)
      }
    }

    if (q?.audioMessage) {
      return {
        kind: 'audio',
        mediaObj: q.audioMessage,
        dlType: 'audio',
        seconds: Number(q.audioMessage.seconds || 0)
      }
    }

    if (q?.imageMessage) {
      return {
        kind: 'image',
        mediaObj: q.imageMessage,
        dlType: 'image',
        seconds: 0
      }
    }
  }

  const mime = String(mediaObj?.mimetype || '').toLowerCase()
  const seconds = Number(mediaObj?.seconds || 0)

  if (/video/i.test(mime) || /videoMessage/.test(mtype)) {
    return { kind: 'video', mediaObj, dlType: 'video', seconds }
  }

  if (/audio|ogg|opus|mpeg|mp3|wav|m4a/.test(mime) || /audioMessage/.test(mtype)) {
    return { kind: 'audio', mediaObj, dlType: 'audio', seconds }
  }

  if (/webp/.test(mime) || /stickerMessage/.test(mtype)) {
    return { kind: 'webp', mediaObj, dlType: 'sticker', seconds }
  }

  if (/image/.test(mime) || /imageMessage/.test(mtype)) {
    return { kind: 'image', mediaObj, dlType: 'image', seconds: 0 }
  }

  return { kind: null, mediaObj: null, dlType: null, seconds: 0 }
}

async function downloadBuffer(node, info, client) {
  if (!info?.mediaObj) return null

  try {
    const stream = await downloadContentFromMessage(info.mediaObj, info.dlType)
    const chunks = []

    for await (const chunk of stream) {
      chunks.push(chunk)
    }

    const buffer = Buffer.concat(chunks)
    if (buffer?.length) return buffer
  } catch {}

  if (typeof node.download === 'function') {
    try {
      const buffer = await node.download()
      if (buffer?.length) return buffer
    } catch {}
  }

  return null
}

function buildExif(pack, author, soundSha256) {
  const json = {
    'sticker-pack-id': 'com.tamabotwa.audiosticker',
    'sticker-pack-name': String(pack || 'TamaBotWa'),
    'sticker-pack-publisher': String(author || 'Rahmad Pratama'),
    emojis: ['🔊'],
    'sound-sha256': soundSha256
  }

  const attr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00,
    0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00,
    0x00, 0x00
  ])

  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf-8')
  const exif = Buffer.concat([attr, jsonBuffer])
  exif.writeUIntLE(jsonBuffer.length, 14, 4)

  return exif
}

async function addExif(webp, pack, author, soundSha256) {
  if (!soundSha256) {
    throw new Error('Hash audio tidak tersedia; metadata sound sticker tidak dapat dibuat.')
  }

  const exif = buildExif(pack, author, soundSha256)
  const mod = (await import('node-webpmux')).default
  const Image = mod?.Image || mod

  if (!Image) {
    throw new Error('node-webpmux tidak menyediakan Image.')
  }

  const img = new Image()
  await img.load(webp)
  img.exif = exif

  return await img.save(null)
}

function isAnim(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) return false

  if (
    buffer.toString('ascii', 12, 16) === 'VP8X' &&
    (buffer[20] & 0x02) !== 0
  ) {
    return true
  }

  return buffer.includes(Buffer.from('ANIM'))
}

async function videoToWebp(buffer) {
  const id = randomBytes(6).toString('hex')
  const input = path.join(os.tmpdir(), `as_vid_${id}.mp4`)
  const output = path.join(os.tmpdir(), `as_out_${id}.webp`)

  try {
    await fs.promises.writeFile(input, buffer)

    for (const [fps, quality] of [[10, 50], [8, 36], [6, 24], [5, 16]]) {
      await execFileAsync(ffmpegBin, [
        '-y',
        '-i', input,
        '-t', String(MAX_VISUAL),
        '-vf',
        `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`,
        '-c:v', 'libwebp_anim',
        '-lossless', '0',
        '-compression_level', '6',
        '-q:v', String(quality),
        '-loop', '0',
        '-preset', 'picture',
        '-an',
        '-vsync', '0',
        output
      ])

      const webp = await fs.promises.readFile(output)
      if (webp.length <= 880 * 1024) return webp
    }

    const finalWebp = await fs.promises.readFile(output)

    if (finalWebp.length > 880 * 1024) {
      throw new Error('WebP masih terlalu besar. Coba video lebih pendek.')
    }

    return finalWebp
  } finally {
    await fs.promises.unlink(input).catch(() => {})
    await fs.promises.unlink(output).catch(() => {})
  }
}

async function imageToWebp(buffer) {
  const sharp = (await import('sharp')).default

  return await sharp(buffer, { animated: true })
    .rotate()
    .resize(512, 512, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .webp({ quality: 82 })
    .toBuffer()
}

function genWave(buffer) {
  const waveform = Buffer.alloc(64)

  for (let i = 0; i < 64; i++) {
    const b = buffer?.length
      ? buffer[(i * 19 + 7) % buffer.length]
      : i * 11

    waveform[i] = 18 + (b % 76)
  }

  return waveform
}

function parseDur(stderr) {
  const matches = [
    ...String(stderr || '').matchAll(
      /time=(\d+):(\d+):(\d+(?:\.\d+)?)/g
    )
  ]

  if (!matches.length) return 0

  const last = matches[matches.length - 1]

  return (
    Number(last[1]) * 3600 +
    Number(last[2]) * 60 +
    Number(last[3])
  )
}

async function toOgg(buffer, ext) {
  const id = randomBytes(6).toString('hex')
  const input = path.join(os.tmpdir(), `sound_in_${id}.${ext}`)
  const step = path.join(os.tmpdir(), `sound_step_${id}.ogg`)
  const output = path.join(os.tmpdir(), `sound_out_${id}.ogg`)

  try {
    await fs.promises.writeFile(input, buffer)

    await execFileAsync(ffmpegBin, [
      '-y',
      '-i', input,
      '-map', '0:a:0',
      '-vn',
      '-t', String(MAX_DURATION),
      '-c:a', 'libopus',
      '-b:a', '64k',
      '-ar', '48000',
      '-f', 'ogg',
      step
    ])

    await execFileAsync(ffmpegBin, [
      '-y',
      '-i', step,
      '-map', '0:a:0',
      '-vn',
      '-ac', '1',
      '-c:a', 'libopus',
      '-b:a', '32k',
      '-ar', '48000',
      '-f', 'ogg',
      output
    ])

    const ogg = await fs.promises.readFile(output)

    if (!ogg || ogg.length < 200) {
      throw new Error('Audio kosong - video ini tidak memiliki audio.')
    }

    return { ogg }
  } finally {
    await fs.promises.unlink(input).catch(() => {})
    await fs.promises.unlink(step).catch(() => {})
    await fs.promises.unlink(output).catch(() => {})
  }
}

async function buildAudio(client, buffer, ext, fallback) {
  const { ogg } = await toOgg(buffer, ext)

  const { audioMessage } = await prepareWAMessageMedia(
    {
      audio: ogg,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: false
    },
    { upload: client.waUploadToServer }
  )

  audioMessage.mimetype = 'audio/ogg; codecs=opus'
  audioMessage.ptt = false
  audioMessage.seconds = Math.max(
    1,
    Math.min(MAX_DURATION, Math.round(Number(fallback) || MAX_DURATION))
  )

  const soundSha256 = createHash('sha256')
    .update(ogg)
    .digest('base64')

  return { audioMessage, soundSha256 }
}

async function sendAudioSticker(client, chat, stickerBuffer, isAnimated, audioMsg) {
  ensurePatched()

  const { stickerMessage } = await prepareWAMessageMedia(
    {
      sticker: stickerBuffer,
      isAnimated
    },
    { upload: client.waUploadToServer }
  )

  if (!audioMsg?.url || !audioMsg?.mediaKey) {
    throw new Error('Audio belum berhasil di-upload ke WhatsApp.')
  }

  stickerMessage.isAnimated = Boolean(isAnimated)
  stickerMessage.audioMessage = audioMsg

  const content = {
    audioStickerMessage: {
      message: { stickerMessage }
    },
    messageContextInfo: {
      messageSecret: randomBytes(32)
    }
  }

  const waMsg = generateWAMessageFromContent(
    chat,
    content,
    { userJid: client.user?.id }
  )

  await client.relayMessage(chat, waMsg.message, {
    messageId: waMsg.key.id
  })
}

let handler = async (
  m,
  { conn, text, usedPrefix, command, RaplyGwe }
) => {
  ensurePatched()

  const client = conn
  const send = (t) => RaplyGwe(t)

  const react = async (emoji) => {
    try {
      await m.react(emoji)
    } catch {
      try {
        await client.sendMessage(m.chat, {
          react: { text: emoji, key: m.key }
        })
      } catch {}
    }
  }

  const key = getSessionKey(m)
  const session = sessions.get(key)
  const rawText = String(text || '').trim()

  if (/^(batal|cancel|stop)$/i.test(rawText)) {
    if (!session) return send('Gak ada sesi aktif.')

    clearUserSession(key)
    await react('✅')
    return send('Sesi dibatalkan.')
  }

  const own = detect(m)
  const quoted = detect(m.quoted)

  if (
    session &&
    !session.processing &&
    (own.kind === 'audio' || quoted.kind === 'audio')
  ) {
    const node = own.kind === 'audio' ? m : m.quoted
    const info = own.kind === 'audio' ? own : quoted

    session.processing = true
    await react('⏳')

    try {
      const buffer = await downloadBuffer(node, info, client)

      if (!buffer?.length) {
        throw new Error('Gagal download audio.')
      }

      const ext = /ogg|opus/i.test(info.mediaObj?.mimetype || '')
        ? 'ogg'
        : 'mp3'

      const audio = await buildAudio(
        client,
        buffer,
        ext,
        info.seconds
      )

      const stickerBuffer = await addExif(
        session.stickerBuffer,
        session.packname,
        session.author,
        audio.soundSha256
      )

      await sendAudioSticker(
        client,
        m.chat,
        stickerBuffer,
        session.isAnimated,
        audio.audioMessage
      )

      clearUserSession(key)
      await react('✅')
      return
    } catch (e) {
      session.processing = false
      await react('❌')
      return send(`Gagal: ${e.message}`)
    }
  }

  const hasOwnVisual = ['video', 'image', 'webp'].includes(own.kind)
  const hasQuotedVisual = ['video', 'image', 'webp'].includes(quoted.kind)
  const hasOwnAudio = own.kind === 'audio'
  const hasQuotedAudio = quoted.kind === 'audio'

  if (
    !hasOwnVisual &&
    !hasQuotedVisual &&
    !hasOwnAudio &&
    !hasQuotedAudio
  ) {
    return send(
      `✦ *AUDIO STICKER* ✦\n\n` +
      `Reply video yang ada suaranya dengan \`${usedPrefix}${command}\` ` +
      `-> langsung jadi stiker bersuara. Max ${MAX_DURATION} detik.\n\n` +
      `Reply foto dengan \`${usedPrefix}${command}\` ` +
      `-> buka sesi 60 detik -> kirim VN.`
    )
  }

  if (
    !hasOwnVisual &&
    !hasQuotedVisual &&
    (hasOwnAudio || hasQuotedAudio)
  ) {
    return send('Kirim / reply foto dulu pake `.audiosticker`.')
  }

  await react('⏳')

  try {
    const [cp, ca] = rawText.includes('|')
      ? rawText.split('|').map(s => s.trim())
      : [rawText, '']

    const packname =
      (/^\d+$/.test(rawText) || !cp)
        ? 'TamaBotWa'
        : cp

    const author = ca || 'Rahmad Pratama'

    const visualNode = hasOwnVisual ? m : m.quoted
    const visualInfo = hasOwnVisual ? own : quoted
    const isVideo = visualInfo.kind === 'video'

    if (isVideo && visualInfo.seconds > MAX_DURATION) {
      await react('❌')
      return send(`Video max ${MAX_DURATION} detik bung!`)
    }

    const visualData = await downloadBuffer(
      visualNode,
      visualInfo,
      client
    )

    if (!visualData?.length) {
      throw new Error('Gagal download video/foto.')
    }

    let stickerBuffer

    if (isVideo) {
      const audio = await buildAudio(
        client,
        visualData,
        'mp4',
        visualInfo.seconds
      )

      stickerBuffer = await addExif(
        await videoToWebp(visualData),
        packname,
        author,
        audio.soundSha256
      )

      await sendAudioSticker(
        client,
        m.chat,
        stickerBuffer,
        true,
        audio.audioMessage
      )

      clearUserSession(key)
      await react('✅')
      return
    }

    if (visualInfo.kind === 'image') {
      stickerBuffer = await imageToWebp(visualData)
    } else {
      stickerBuffer = visualData
    }

    const isAnimated =
      visualInfo.kind === 'webp'
        ? isAnim(stickerBuffer)
        : false

    const timer = setTimeout(() => {
      if (sessions.has(key)) {
        sessions.delete(key)

        client.sendMessage(
          m.chat,
          { text: '⏰ Sesi habis.' },
          { quoted: m }
        ).catch(() => {})
      }
    }, 60 * 1000)

    sessions.set(key, {
      stickerBuffer,
      isAnimated,
      packname,
      author,
      expiresAt: Date.now() + 60 * 1000,
      processing: false,
      timer
    })

    return send(
      `✦ *SESI AKTIF* ✦\n` +
      `Kirim VN / Audio dalam 60 detik biar jadi stiker bersuara.`
    )
  } catch (e) {
    console.error('[audiosticker]', e)
    await react('❌')
    await send(`❌ Gagal: ${e.message}`)
  }
}

handler.help = ['audiosticker']
handler.tags = ['sticker']
handler.command = /^(audiosticker|sa)$/i

export default handler
