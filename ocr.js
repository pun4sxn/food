const assets={"/ocr/tesseract.min.js":["tesseract.js@5.1.1/dist/tesseract.min.js","a8e29918d098b2b06e1012bdaeffb4aec0445c5d5654709023e0bd1f442a80e8"],"/ocr/worker.min.js":["tesseract.js@5.1.1/dist/worker.min.js","aca1229639fc9907d86f96e825955a2b7c5716d17f3bc3acd71f9c7ab66181fc"],"/ocr/tesseract-core-lstm.wasm.js":["tesseract.js-core@5.1.1/tesseract-core-lstm.wasm.js","8f04aa0cc81e7bde33f80e92fa01a7a665f0b4884d098acf5de9c7104a11dfaa"],"/ocr/eng.traineddata.gz":["@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz","45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91"],"/ocr/tha.traineddata.gz":["@tesseract.js-data/tha@1.0.0/4.0.0_best_int/tha.traineddata.gz","4550a5505184d1b79cf10416d5b19e643001d95411d5e717954dd26feef3ae74"]}
import {createHash} from 'node:crypto'
export default async function handler(req,res){
 const name='/ocr/'+req.query.file
 if(req.method!=='GET'||!Object.hasOwn(assets,name))return res.status(404).end()
 const [file,hash]=assets[name]
 const r=await fetch('https://cdn.jsdelivr.net/npm/'+file)
 const bytes=Buffer.from(await r.arrayBuffer())
 if(!r.ok||createHash('sha256').update(bytes).digest('hex')!==hash)return res.status(502).end()
 res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':'application/octet-stream')
 res.setHeader('Cache-Control','public, max-age=604800, s-maxage=604800')
 return res.status(200).end(bytes)
}
