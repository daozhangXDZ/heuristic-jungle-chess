// 日常打包只需要 Node.js。更换游戏原图后可加 --images 刷新手册专用的 WebP 缩略图。
const fs = require('node:fs');
const path = require('node:path');
const docs = path.resolve(__dirname, '../docs');
const read = name => fs.readFileSync(path.join(docs, name), 'utf8');

if (process.argv.includes('--images')) {
  const { execFileSync } = require('node:child_process');
  const dir = path.join(docs, 'guide-images');
  fs.mkdirSync(dir, { recursive:true });
  function thumbnail(input, output, options) {
    execFileSync('magick', [
      path.join(docs, '../assets', input + '.webp'), ...options, '-strip',
      '-define', 'webp:method=6', path.join(dir, output + '.webp')
    ]);
  }
  // 只编码页眉可见范围。按原来 61% 的垂直定位裁切，并预先合成深绿色渐变。
  thumbnail('jungle', 'header', [
    '-crop', '1659x580+0+224', '+repage', '-resize', '960x', '-depth', '8',
    '(', '-size', '1x45', 'gradient:#072f28f7-#073d30dc', '-size', '1x55',
    'gradient:#073d30dc-#113a2f45', '-append', '-rotate', '-90', '-resize', '960x336!', ')',
    '-composite', '-quality', '29'
  ]);
  for (const id of ['1','6','8','icon']) {
    const icon = id === 'icon';
    thumbnail(icon ? '1' : id, id, ['-resize', icon ? '24x' : '96x', '-quality', '60', '-define', 'webp:alpha-quality=60']);
  }
}

const css = read('guide.css').trim()
  .replace(/\s*([{},;])\s*/g, '$1').replace(/:\s+/g, ':').replace(/;}/g, '}');
const html = read('guide.html').trim().replace(/>\s*\n\s*</g, '><')
  .replace('<link rel="stylesheet" href="guide.css">', () => '<style>' + css + '</style>')
  .replace(/guide-images\/[\w-]+\.webp/g, src =>
    'data:image/webp;base64,' + fs.readFileSync(path.join(docs, src)).toString('base64'));
if (/(?:src=|href=|url\()["'](?!data:)/.test(html)) throw Error('有未内嵌的文件');
const out = path.resolve(docs, '../启发式斗兽棋技术手册.html');
fs.writeFileSync(out, html);
console.log(out, (Buffer.byteLength(html) / 1024).toFixed(1) + ' KiB');
