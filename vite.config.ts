import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function aveGmicDevPlugin(): Plugin {
  const rootDir = fileURLToPath(new URL('.', import.meta.url))
  const gmicDir = path.join(rootDir, 'src-tauri', 'resources', 'gmic')
  const gmicExe = path.join(gmicDir, 'gmic.exe')
  const updateFile = path.join(gmicDir, 'update410.gmic')

  let activePreviewChild: ChildProcess | null = null
  let jobSeq = 0

  return {
    name: 'ave-gmic-dev-middleware',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__ave_gmic/status', (_req, res) => {
        const available = fs.existsSync(gmicExe) && fs.existsSync(updateFile)
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ available, version: '4.1.0' }))
      })

      server.middlewares.use('/__ave_gmic/run', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end('Method Not Allowed')
          return
        }
        if (!fs.existsSync(gmicExe) || !fs.existsSync(updateFile)) {
          res.statusCode = 503
          res.end("G'MIC bulunamadı")
          return
        }

        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          const body = Buffer.concat(chunks)
          if (body.length < 4) {
            res.statusCode = 400
            res.end('Eksik başlık')
            return
          }
          const hdrLen = body.readUInt32LE(0)
          if (body.length < 4 + hdrLen) {
            res.statusCode = 400
            res.end('Bozuk başlık')
            return
          }

          let header: {
            width: number
            height: number
            command: string
            args: string
            isPreview: boolean
          }
          try {
            header = JSON.parse(body.subarray(4, 4 + hdrLen).toString('utf8'))
          } catch {
            res.statusCode = 400
            res.end('JSON başlık okunamadı')
            return
          }

          if (
            !header.command ||
            !/^[a-zA-Z0-9_]{1,64}$/.test(header.command) ||
            header.width < 1 ||
            header.height < 1 ||
            header.width > 8192 ||
            header.height > 8192
          ) {
            res.statusCode = 400
            res.end("Geçersiz G'MIC komutu veya boyutu")
            return
          }

          const rgba = body.subarray(4 + hdrLen)
          const expectedLen = header.width * header.height * 4
          if (rgba.length !== expectedLen) {
            res.statusCode = 400
            res.end('Piksel arabelleği boyutu uyuşmuyor')
            return
          }

          if (header.isPreview && activePreviewChild) {
            try {
              activePreviewChild.kill()
            } catch {
              // ignore stale child kill failure
            }
            activePreviewChild = null
          }

          const seq = ++jobSeq
          const inPath = path.join(os.tmpdir(), `ave_dev_gmic_${process.pid}_${seq}.in.rgba`)
          const outPath = path.join(os.tmpdir(), `ave_dev_gmic_${process.pid}_${seq}.out.rgba`)

          const safeRemove = (filePath: string) => {
            try {
              fs.rmSync(filePath, { force: true })
            } catch {
              // On Windows, gmic.exe may briefly keep a handle open right after kill().
              setTimeout(() => {
                try {
                  fs.rmSync(filePath, { force: true })
                } catch {
                  // Ignore lingering temp file; OS tmpdir cleanup will reclaim it.
                }
              }, 200)
            }
          }

          let cleanedUp = false
          const cleanup = () => {
            if (cleanedUp) return
            cleanedUp = true
            safeRemove(inPath)
            safeRemove(outPath)
          }

          try {
            fs.writeFileSync(inPath, rgba)
          } catch (err) {
            cleanup()
            res.statusCode = 500
            res.end(String(err))
            return
          }

          const cliArgs = [
            '-v',
            '-99',
            '-m',
            updateFile.replace(/\\/g, '/'),
            '-input',
            `raw:${inPath.replace(/\\/g, '/')},uint8,4,${header.width},${header.height},1`,
            '-permute',
            'yzcx',
            `-${header.command}`,
          ]
          const trimmedArgs = (header.args ?? '').trim()
          if (trimmedArgs.length > 0) {
            cliArgs.push(trimmedArgs)
          }
          cliArgs.push(
            '-keep[0]',
            '-to_rgba',
            '-cut',
            '0,255',
            '-round',
            '-resize',
            `${header.width},${header.height},1,4,1`,
            '-permute',
            'cxyz',
            '-output',
            `raw:${outPath.replace(/\\/g, '/')},uint8`,
          )

          let settled = false
          const child = spawn(gmicExe, cliArgs, {
            cwd: gmicDir,
            windowsHide: true,
            stdio: ['ignore', 'ignore', 'pipe'],
          })
          if (header.isPreview) {
            activePreviewChild = child
          }

          const stderrChunks: Buffer[] = []
          child.stderr?.on('data', (d: Buffer) => stderrChunks.push(d))

          const timer = setTimeout(() => {
            if (settled) return
            settled = true
            try {
              child.kill()
            } catch {
              // ignore
            }
            setTimeout(cleanup, 120)
            if (!res.writableEnded) {
              res.statusCode = 504
              res.end("G'MIC işlemi zaman aşımına uğradı")
            }
          }, 30000)

          const abortInFlight = () => {
            if (!settled && header.isPreview) {
              settled = true
              clearTimeout(timer)
              try {
                child.kill()
              } catch {
                // ignore
              }
              setTimeout(cleanup, 120)
            }
          }

          child.once('close', cleanup)

          req.on('aborted', abortInFlight)
          res.on('close', () => {
            if (!res.writableFinished) {
              abortInFlight()
            }
          })

          child.on('exit', (code, signal) => {
            if (activePreviewChild === child) {
              activePreviewChild = null
            }
            if (settled) return
            settled = true
            clearTimeout(timer)

            if (signal === 'SIGTERM' || signal === 'SIGKILL') {
              cleanup()
              if (!res.writableEnded) {
                res.statusCode = 499
                res.end('ABORTED')
              }
              return
            }

            if (code !== 0) {
              const msg = Buffer.concat(stderrChunks).toString('utf8').trim()
              cleanup()
              if (!res.writableEnded) {
                res.statusCode = 500
                res.end(msg || `G'MIC hata kodu: ${code}`)
              }
              return
            }

            try {
              const outBytes = fs.readFileSync(outPath)
              cleanup()
              if (outBytes.length !== expectedLen) {
                res.statusCode = 500
                res.end('Çıktı boyutu uyuşmuyor')
                return
              }
              res.setHeader('Content-Type', 'application/octet-stream')
              res.end(outBytes)
            } catch (err) {
              cleanup()
              if (!res.writableEnded) {
                res.statusCode = 500
                res.end(String(err))
              }
            }
          })
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), aveGmicDevPlugin()],
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**', '**/public/models/**'],
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  css: {
    modules: {
      localsConvention: 'camelCaseOnly',
    },
  },
})
