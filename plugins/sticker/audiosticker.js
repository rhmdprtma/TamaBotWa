import { prepareWAMessageMedia, proto, downloadContentFromMessage, generateWAMessageFromContent } from '@whiskeysockets/baileys'
import { randomBytes } from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import fs from 'fs'
import path from 'path'
import os from 'os'

let ffmpegBin = 'ffmpeg'
try { const installer = (await import('@ffmpeg-installer/ffmpeg')).default; if (installer.path) ffmpegBin = installer.path } catch {}
const execFileAsync = promisify(execFile)

const MAX_DURATION = 60
const MAX_VISUAL = 10

if (!globalThis.__audioStickerSessions) globalThis.__audioStickerSessions = new Map()
const sessions = globalThis.__audioStickerSessions

// ===== PATCH DUA LAPIS ALA OURIN - JANGAN DIHAPUS =====
// Lapis 1: StickerMessage.audioMessage -> tag 210
// Lapis 2: Message.audioStickerMessage -> tag 1074
function patchProtoInstance(p) {
  const M = p?.Message
  if (!M || M.__audioStickerPatchedV3) return

  if (M.StickerMessage) {
    const prevStickerEncode = M.StickerMessage.encode
    M.StickerMessage.encode = function (message, writer) {
      const audio = message?.audioMessage
      if (audio && Object.prototype.hasOwnProperty.call(message, 'audioMessage')) {
        delete message.audioMessage
      }
      const w = prevStickerEncode.call(this, message, writer)
      if (audio && M.AudioMessage) {
        message.audioMessage = audio
        M.AudioMessage.encode(audio, w.uint32(210).fork()).ldelim()
      }
      return w
    }

    if (typeof M.StickerMessage.fromObject === 'function') {
      const prevStickerFromObj = M.StickerMessage.fromObject
      M.StickerMessage.fromObject = function (object) {
        const msg = prevStickerFromObj.call(this, object)
        if (object?.audioMessage) {
          msg.audioMessage = M.AudioMessage?.fromObject
            ? M.AudioMessage.fromObject(object.audioMessage)
            : object.audioMessage
        }
        return msg
      }
    }
  }

  const prevMsgEncode = M.encode
  M.encode = function (message, writer) {
    const asm = message?.audioStickerMessage
    if (asm) {
      if (Object.prototype.hasOwnProperty.call(message, 'stickerMessage')) {
        delete message.stickerMessage
      }
      if (Object.prototype.hasOwnProperty.call(message, 'audioStickerMessage')) {
        delete message.audioStickerMessage
      }
    }
    const w = prevMsgEncode.call(this, message, writer)
    if (asm && M.FutureProofMessage) {
      message.audioStickerMessage = asm
      M.FutureProofMessage.encode(asm, w.uint32(1074).fork()).ldelim()
    }
    return w
  }

  if (typeof M.fromObject === 'function') {
    const prevMsgFromObj = M.fromObject
    M.fromObject = function (object) {
      const msg = prevMsgFromObj.call(this, object)
      if (object?.audioStickerMessage) {
        const inner = object.audioStickerMessage.message || object.audioStickerMessage
        if (inner?.stickerMessage && object.audioStickerMessage.message?.stickerMessage?.audioMessage) {
          inner.stickerMessage.audioMessage = object.audioStickerMessage.message.stickerMessage.audioMessage
        }
        msg.audioStickerMessage = { message: inner }
        delete msg.stickerMessage
        if (inner) {
          Object.setPrototypeOf(msg, inner)
        }
      }
      return msg
    }
  }

  M.__audioStickerPatchedV3 = true
}

function ensurePatched() {
  if (proto) patchProtoInstance(proto)
}

function getSessionKey(m) { return `${m.chat}:${m.sender}` }
function clearUserSession(key) { const e = sessions.get(key); if (e?.timer) clearTimeout(e.timer); sessions.delete(key) }

function detect(m) {
  if (!m) return { kind: null, mediaObj: null, dlType: null, seconds: 0 }
  let mtype = m.mtype || ''
  let mediaObj = m.msg || null
  if (mtype === 'extendedTextMessage' || mtype === 'conversation' || !mtype) {
    let q = m.message?.extendedTextMessage?.contextInfo?.quotedMessage || m.msg?.contextInfo?.quotedMessage
    if (q?.videoMessage) return { kind: 'video', mediaObj: q.videoMessage, dlType: 'video', seconds: Number(q.videoMessage.seconds || 0) }
    if (q?.audioMessage) return { kind: 'audio', mediaObj: q.audioMessage, dlType: 'audio', seconds: Number(q.audioMessage.seconds || 0) }
    if (q?.imageMessage) return { kind: 'image', mediaObj: q.imageMessage, dlType: 'image', seconds: 0 }
  }
  let mime = String(mediaObj?.mimetype || '').toLowerCase()
  let seconds = Number(mediaObj?.seconds || 0)
  if (/video/i.test(mime) || /videoMessage/.test(mtype)) return { kind: 'video', mediaObj, dlType: 'video', seconds }
  if (/audio|ogg|opus|mpeg|mp3|wav|m4a/.test(mime) || /audioMessage/.test(mtype)) return { kind: 'audio', mediaObj, dlType: 'audio', seconds }
  if (/webp/.test(mime) || /stickerMessage/.test(mtype)) return { kind: 'webp', mediaObj, dlType: 'sticker', seconds }
  if (/image/.test(mime) || /imageMessage/.test(mtype)) return { kind: 'image', mediaObj, dlType: 'image', seconds: 0 }
  return { kind: null, mediaObj: null, dlType: null, seconds: 0 }
}

async function downloadBuffer(node, info, client) {
  if (!info?.mediaObj) return null
  try { const s = await downloadContentFromMessage(info.mediaObj, info.dlType); const c = []; for await (const x of s) c.push(x); const b = Buffer.concat(c); if (b?.length) return b } catch {}
  if (typeof node.download === 'function') { try { const b = await node.download(); if (b?.length) return b } catch {} }
  return null
}
function buildExif(pack, auth) {
  const json = { 'sticker-pack-id': 'com.tamabotwa.audiosticker', 'sticker-pack-name': String(pack || 'TamaBotWa'), 'sticker-pack-publisher': String(auth || 'Rahmad Pratama'), emojis: ['🔊'] }
  const attr = Buffer.from([0x49,0x49,0x2a,0x00,0x08,0x00,0x00,0x00,0x01,0x00,0x41,0x57,0x07,0x00,0x00,0x00,0x00,0x00,0x16,0x00,0x00,0x00])
  const jb = Buffer.from(JSON.stringify(json), 'utf-8'); const ex = Buffer.concat([attr, jb]); ex.writeUIntLE(jb.length, 14, 4); return ex
}
async function addExif(webp, pack, auth) {
  const exif = buildExif(pack, auth)
  try { const mod = (await import('node-webpmux')).default; const Img = mod?.Image || mod; if (Img) { const img = new Img(); await img.load(webp); img.exif = exif; return await img.save(null) } } catch {}
  return webp
}
function isAnim(buf) { if (!Buffer.isBuffer(buf) || buf.length < 22) return false; if (buf.toString('ascii', 12, 16) === 'VP8X' && (buf[20] & 0x02) !== 0) return true; return buf.includes(Buffer.from('ANIM')) }

async function videoToWebp(buffer) {
  const id = randomBytes(6).toString('hex'); const inp = path.join(os.tmpdir(), `as_vid_${id}.mp4`); const out = path.join(os.tmpdir(), `as_out_${id}.webp`)
  try {
    await fs.promises.writeFile(inp, buffer)
    for (const [fps, qv] of [[10,50],[8,36],[6,24],[5,16]]) {
      await execFileAsync(ffmpegBin, ['-y','-i',inp,'-t',String(MAX_VISUAL),'-vf',`fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`,'-c:v','libwebp','-lossless','0','-compression_level','6','-q:v',String(qv),'-loop','0','-preset','picture','-an','-vsync','0',out])
      const webp = await fs.promises.readFile(out); if (webp.length <= 880*1024) return webp
    }
    return await fs.promises.readFile(out)
  } finally { await fs.promises.unlink(inp).catch(()=>{}); await fs.promises.unlink(out).catch(()=>{}) }
}
async function imageToWebp(buffer) {
  const sharp = (await import('sharp')).default
  return await sharp(buffer, { animated: true }).rotate().resize(512,512,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).webp({quality:82}).toBuffer()
}
function genWave(buf) { const wf = Buffer.alloc(64); for (let i=0;i<64;i++){ const b = buf?.length ? buf[(i*19+7)%buf.length] : i*11; wf[i]=18+(b%76) } return wf }
function parseDur(stderr) { const ms=[...String(stderr||'').matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)]; if(!ms.length) return 0; const l=ms[ms.length-1]; return Number(l[1])*3600+Number(l[2])*60+Number(l[3]) }

async function toOgg(buffer, ext) {
  const id = randomBytes(6).toString('hex'); const inp = path.join(os.tmpdir(), `ptt_in_${id}.${ext}`); const out = path.join(os.tmpdir(), `ptt_out_${id}.ogg`)
  try {
    await fs.promises.writeFile(inp, buffer)
    const { stderr } = await execFileAsync(ffmpegBin, ['-y','-i',inp,'-vn','-t',String(MAX_DURATION),'-af','aresample=48000:async=1:first_pts=0','-c:a','libopus','-b:a','48k','-ac','1','-ar','48000','-f','ogg',out])
    const ogg = await fs.promises.readFile(out); if(!ogg || ogg.length<200) throw new Error('Audio kosong - video ini gak ada suaranya')
    return { ogg, sec: parseDur(stderr) }
  } finally { await fs.promises.unlink(inp).catch(()=>{}); await fs.promises.unlink(out).catch(()=>{}) }
}
async function buildAudio(client, buffer, ext, fallback) {
  const { ogg, sec } = await toOgg(buffer, ext)
  const { audioMessage } = await prepareWAMessageMedia({ audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { upload: client.waUploadToServer })
  const s = sec>0?sec:fallback>0?fallback:5
  audioMessage.seconds = Math.max(1, Math.min(MAX_DURATION, Math.round(s))); audioMessage.ptt = true; audioMessage.mimetype = 'audio/ogg; codecs=opus'
  if (!audioMessage.waveform?.length) audioMessage.waveform = genWave(ogg)
  return audioMessage
}

async function sendAudioSticker(client, chat, stickerBuf, isAnimated, audioMsg) {
  ensurePatched()
  const prepared = await prepareWAMessageMedia({ sticker: stickerBuf, isAnimated }, { upload: client.waUploadToServer })
  prepared.stickerMessage.isAnimated = Boolean(isAnimated)
  prepared.stickerMessage.audioMessage = audioMsg

  // Cara kirim punya Ourin: pake __proto__ + audioStickerMessage
  const payload = {
    __proto__: prepared,
    audioStickerMessage: { message: prepared },
    messageContextInfo: { messageSecret: randomBytes(32) }
  }
  await client.relayMessage(chat, payload, {})
}

let handler = async (m, { conn, text, usedPrefix, command, RaplyGwe }) => {
  ensurePatched()
  const client = conn
  const send = (t) => RaplyGwe(t)
  const react = async (e) => { try { await m.react(e) } catch { try { await client.sendMessage(m.chat, { react: { text: e, key: m.key } }) } catch {} } }
  const key = getSessionKey(m)
  const session = sessions.get(key)
  const rawText = String(text || '').trim()

  if (/^(batal|cancel|stop)$/i.test(rawText)) { if (!session) return send('Gak ada sesi aktif.'); clearUserSession(key); await react('✅'); return send('Sesi dibatalkan.') }

  const own = detect(m)
  const quoted = detect(m.quoted)

  if (session && !session.processing && (own.kind === 'audio' || quoted.kind === 'audio')) {
    const node = own.kind === 'audio' ? m : m.quoted
    const info = own.kind === 'audio' ? own : quoted
    session.processing = true; await react('⏳')
    try {
      const buf = await downloadBuffer(node, info, client); if (!buf?.length) throw new Error('Gagal download audio.')
      const ext = /ogg|opus/i.test(info.mediaObj?.mimetype||'') ? 'ogg' : 'mp3'
      const audioMsg = await buildAudio(client, buf, ext, info.seconds)
      await sendAudioSticker(client, m.chat, session.stickerBuffer, session.isAnimated, audioMsg)
      clearUserSession(key); await react('✅'); return
    } catch (e) { session.processing = false; await react('❌'); return send(`Gagal: ${e.message}`) }
  }

  const hasOwnVisual = ['video','image','webp'].includes(own.kind)
  const hasQuotedVisual = ['video','image','webp'].includes(quoted.kind)
  const hasOwnAudio = own.kind === 'audio'
  const hasQuotedAudio = quoted.kind === 'audio'

  if (!hasOwnVisual && !hasQuotedVisual && !hasOwnAudio && !hasQuotedAudio) {
    return send(`✦ *AUDIO STICKER* ✦\n\nReply video yang ada suaranya dengan \`${usedPrefix}${command}\` -> langsung jadi stiker bersuara. Max ${MAX_DURATION} detik.\n\nReply foto dengan \`${usedPrefix}${command}\` -> buka sesi 60 detik -> kirim VN.`)
  }
  if (!hasOwnVisual && !hasQuotedVisual && (hasOwnAudio || hasQuotedAudio)) return send('Kirim / reply foto dulu pake `.audiosticker`.')

  await react('⏳')
  try {
    const [cp, ca] = rawText.includes('|') ? rawText.split('|').map(s=>s.trim()) : [rawText, '']
    const packname = (/^\d+$/.test(rawText) || !cp) ? 'TamaBotWa' : cp
    const author = ca || 'Rahmad Pratama'
    const visualNode = hasOwnVisual ? m : m.quoted
    const visualInfo = hasOwnVisual ? own : quoted
    const isVideo = visualInfo.kind === 'video'
    if (isVideo && visualInfo.seconds > MAX_DURATION) { await react('❌'); return send(`Video max ${MAX_DURATION} detik bung!`) }
    const visualData = await downloadBuffer(visualNode, visualInfo, client)
    if (!visualData?.length) throw new Error('Gagal download video/foto.')

    let stickerBuf
    if (isVideo) stickerBuf = await addExif(await videoToWebp(visualData), packname, author)
    else if (visualInfo.kind === 'image') stickerBuf = await addExif(await imageToWebp(visualData), packname, author)
    else stickerBuf = await addExif(visualData, packname, author)
    const isAnimated = isVideo || isAnim(stickerBuf)

    if (isVideo) {
      const audioMsg = await buildAudio(client, visualData, 'mp4', visualInfo.seconds)
      await sendAudioSticker(client, m.chat, stickerBuf, true, audioMsg)
      clearUserSession(key); await react('✅'); return
    }

    const timer = setTimeout(() => { if (sessions.has(key)) { sessions.delete(key); client.sendMessage(m.chat, { text: '⏰ Sesi habis.' }, { quoted: m }).catch(()=>{}) } }, 60*1000)
    sessions.set(key, { stickerBuffer: stickerBuf, isAnimated, expiresAt: Date.now()+60*1000, processing: false, timer })
    return send(`✦ *SESI AKTIF* ✦\nKirim VN / Audio dalam 60 detik biar jadi stiker bersuara.`)
  } catch (e) { console.error('[audiosticker]', e); await react('❌'); await send(`❌ Gagal: ${e.message}`) }
}

handler.help = ['audiosticker']
handler.tags = ['sticker']
handler.command = /^(audiosticker|sa)$/i
export default handler
