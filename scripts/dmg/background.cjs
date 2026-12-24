const fs=require('fs'), path=require('path')
const root=process.argv[2], S=process.argv[3]
const {Resvg}=require(path.join(root,'node_modules/@resvg/resvg-js'))
const t=(x,y,size,s,rot=0,w=700)=>`<text x="${x}" y="${y}" font-family="Gaegu" font-weight="${w}" font-size="${size}" fill="#fff" text-anchor="middle" transform="rotate(${rot} ${x} ${y})">${s}</text>`
const line=d=>`<path d="${d}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="660" height="440" viewBox="0 0 660 440">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#cfa0e0"/><stop offset=".55" stop-color="#e283b4"/><stop offset="1" stop-color="#f2a596"/></linearGradient></defs>
<rect width="660" height="440" fill="url(#g)"/>
${t(330,58,36,'for people who reinstall Obsidian',-1.5)}
${t(330,94,36,'every six months',-1.5)}
${line('M262 212 C 300 184, 362 184, 398 210')}${line('M383 209 L398 210 L395 195')}
${t(330,174,25,'drag me over!',-3)}
${line('M108 160 l12 10')}${line('M94 180 l15 5')}${line('M129 147 l6 14')}
${t(330,360,30,'markdown for people who hate markdown',1)}
${t(330,394,23,'(plain files, nothing to configure)',1,400)}
</svg>`
for (const [z,n] of [[1,'bg.png'],[2,'bg@2x.png']]) {
  const r=new Resvg(svg,{fitTo:{mode:'zoom',value:z},font:{fontFiles:[S+'/Gaegu-Regular.ttf',S+'/Gaegu-Bold.ttf'],loadSystemFonts:false}})
  fs.writeFileSync(S+'/'+n,r.render().asPng())
}
