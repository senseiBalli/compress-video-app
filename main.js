const path = require('path')
const fs = require('fs')

const { app, BrowserWindow, ipcMain } = require('electron')
const { spawn, execSync } = require('child_process')

const ffmpegRaw = require('ffmpeg-static')
const ffmpegPath = ffmpegRaw.replace('app.asar', 'app.asar.unpacked')
const ffprobeRaw = require('ffprobe-static').path
const ffprobePath = ffprobeRaw.replace('app.asar', 'app.asar.unpacked')

let win

function createWindow() {
  win = new BrowserWindow({
    width: 900,
    height: 600,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true
    }
  })
  win.loadFile('index.html')
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })

function parseTimeToSeconds(t) {
  const m = /(\d+):(\d+):(\d+\.?\d*)/.exec(t)
  if (!m) return 0
  const h = parseInt(m[1], 10), min = parseInt(m[2], 10), s = parseFloat(m[3])
  return h * 3600 + min * 60 + s
}

function ffprobeDurationSeconds(input) {
  const out = execSync(`"${ffprobePath}" -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${input}"`, { encoding: 'utf8' }).trim()
  const d = parseFloat(out)
  if (!d || d <= 0) throw new Error('Invalid duration')
  return d
}

function runTwoPass(input, output, videoKbps, audioKbps, passlog) {
  const p1 = spawn(ffmpegPath, ['-y','-i',input,'-c:v','libx264','-b:v',`${videoKbps}k`,'-pass','1','-passlogfile',passlog,'-an','-f','mp4',process.platform==='win32'?'NUL':'/dev/null'], { stdio: 'inherit' })
  return new Promise((resolve, reject) => {
    p1.on('exit', (code) => {
      if (code !== 0) return reject(new Error('First pass failed'))
      const p2 = spawn(ffmpegPath, ['-y','-i',input,'-c:v','libx264','-b:v',`${videoKbps}k`,'-pass','2','-passlogfile',passlog,'-c:a','aac','-b:a',`${audioKbps}k`,'-movflags','+faststart',output], { stdio: ['ignore','ignore','pipe'] })
      p2.stderr.on('data', (buf) => {
        const s = buf.toString()
        const m = /time=(\d+:\d+:\d+\.\d+)/.exec(s)
        if (m && currentDurationSec > 0) {
          const sec = parseTimeToSeconds(m[1])
          const pct = Math.max(0, Math.min(100, Math.floor((sec / currentDurationSec) * 100)))
          win?.webContents.send('compress-progress', { percent: pct })
        }
      })
      p2.on('exit', (code2) => {
        if (code2 !== 0) return reject(new Error('Second pass failed'))
        try { fs.unlinkSync(passlog + '-0.log') } catch {}
        try { fs.unlinkSync(passlog + '-0.log.mbtree') } catch {}
        resolve()
      })
    })
  })
}

let currentDurationSec = 0
ipcMain.handle('compress-video', async (_e, { input, targetMB }) => {
  const audioKbps = 96
  const duration = ffprobeDurationSeconds(input)
  currentDurationSec = duration
  const { dir, name, ext } = path.parse(input)
  const output = path.join(dir, `${name}_output${ext}`)
  const targetBits = targetMB * 1024 * 1024 * 8
  let videoBitsBudget = targetBits - audioKbps * 1000 * duration
  if (videoBitsBudget <= 0) throw new Error('Target too small for audio')
  let videoKbps = Math.max(100, Math.floor(videoBitsBudget / duration / 1000))
  videoKbps = Math.floor(videoKbps * 0.97)
  const passlog = path.join(process.cwd(), `ffmpeg2pass_${Date.now()}`)
  let attempts = 0
  while (attempts < 5) {
    attempts++
    await runTwoPass(input, output, videoKbps, audioKbps, passlog)
    const sizeMB = fs.statSync(output).size / (1024 * 1024)
    if (sizeMB <= targetMB) {
      win?.webContents.send('compress-progress', { percent: 100 })
      return { output, sizeMB: Number(sizeMB.toFixed(2)), videoKbps }
    }
    videoKbps = Math.floor(videoKbps * 0.9)
  }
  const sizeMB = fs.statSync(output).size / (1024 * 1024)
  win?.webContents.send('compress-progress', { percent: 100 })
  return { output, sizeMB: Number(sizeMB.toFixed(2)), videoKbps }
})
