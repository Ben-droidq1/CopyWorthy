import { spawn } from 'node:child_process'

const shell = process.platform === 'win32'

const children = [
  spawn('npm', ['--prefix', 'backend', 'run', 'dev'], {
    stdio: 'inherit',
    shell,
  }),
  spawn('npm', ['--prefix', 'frontend', 'run', 'dev'], {
    stdio: 'inherit',
    shell,
  }),
]

let stopping = false

function stop(exitCode = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (!child.killed) child.kill('SIGINT')
  }
  setTimeout(() => process.exit(exitCode), 250).unref()
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

for (const child of children) {
  child.on('exit', (code) => {
    if (!stopping) stop(code ?? 0)
  })
}
