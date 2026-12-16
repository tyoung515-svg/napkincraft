import factory from 'replicad-opencascadejs'
import { setOC } from 'replicad'
import { model, fromFile } from './geometry.js'
let current, ready
onmessage = async ({ data: { id, action, args, bytes } }) => {
  try {
    if (!ready) {
      const kernel = await WebAssembly.compile(bytes)
      ready = factory({
        print: () => {},
        instantiateWasm: (imports, init) => init(new WebAssembly.Instance(kernel, imports))
      }).then(setOC)
    }
    await ready
    let result
    if (action === 'model') {
      current = model(args)
      result = current.body
    } else if (action === 'import') {
      const imported = await fromFile(args)
      current = imported.part
      result = { body: current.body, design: imported.design }
    } else if (action === 'measure') result = args.map(current.measure)
    else result = current[action]()
    postMessage({ id, result })
  } catch (e) {
    postMessage({ id, error: e?.message || 'Could not build this solid. Check the dimensions and marks.' })
  }
}
