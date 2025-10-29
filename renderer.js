let selectedMB = 10
let filePath = null

window.addEventListener('dragover', e => e.preventDefault())
window.addEventListener('drop', e => e.preventDefault())

document.querySelectorAll('button[data-mb]').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('button[data-mb]').forEach(x => x.classList.remove('active'))
    b.classList.add('active')
    selectedMB = parseInt(b.dataset.mb, 10)
  })
})

const drop = document.getElementById('drop')
drop.addEventListener('dragover', e => e.preventDefault())
drop.addEventListener('drop', async e => {
  e.preventDefault()

  const f = e.dataTransfer.files?.[0]
  if (!f) return

  const realPath = window.api.getPathFromDrop(f)
  if (!realPath) return

  document.getElementById('bar').style.width = '0%'
  document.getElementById('message').textContent = ''
  document.getElementById('compress').disabled = false

  filePath = realPath
  document.getElementById('file').textContent = realPath
})


document.getElementById('compress').addEventListener('click', async () => {
  if (!filePath) return
  document.getElementById('compress').disabled = true
  document.getElementById('bar').style.width = '0%'
  const res = await window.api.compress(filePath, selectedMB)
  document.getElementById('message').textContent = `Feito: ${res.sizeMB} MB, bitrate ${res.videoKbps} kbps`
  document.getElementById('compress').disabled = false
})

window.api.onProgress(p => {
  document.getElementById('bar').style.width = `${p.percent}%`
})
