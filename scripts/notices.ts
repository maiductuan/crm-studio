/** Gom giấy phép của các gói được đóng vào giao diện web, chạy sau vite build. */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
const queue = ['react', 'react-dom', 'react-router', '@tanstack/react-query', '@fontsource/be-vietnam-pro', 'lucide-react'], seen = new Set<string>()
let out = 'Thư viện bên thứ ba trong giao diện web\n'
while (queue.length) {
  const name = queue.shift()!, dir = `node_modules/${name}`
  if (seen.has(name) || !existsSync(dir)) continue
  seen.add(name)
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')), file = readdirSync(dir).find(f => /^licen[sc]e/i.test(f))
  if (!file) throw new Error(`Gói ${name} không kèm tệp giấy phép`)
  out += `\n${'='.repeat(70)}\n${name} ${pkg.version} (${pkg.license})\n\n${readFileSync(`${dir}/${file}`, 'utf8')}\n`
  queue.push(...Object.keys(pkg.dependencies ?? {}))
}
writeFileSync('web/dist/third-party-notices.txt', out)
console.log(`Đã ghi giấy phép của ${seen.size} gói`)
