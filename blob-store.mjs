import { get, put, list } from '@vercel/blob'
import { createHash } from 'node:crypto'

// Keep immutable payment events separate so a late link response cannot undo payment.
export function blobStore(client = {get, put, list}) {
  const read = async path => {
    const file = await client.get(path+'.json', {access:'private',useCache:false})
    if (!file) return null
    return new Response(file.stream).json()
  }
  const write = (path,data,overwrite=false) => client.put(path+'.json',JSON.stringify(data),{
    access:'private',addRandomSuffix:false,allowOverwrite:overwrite,contentType:'application/json'
  })
  return {
    catalog: club => read('prices/'+club),
    setPrices: (club,data) => write('prices/'+club,data,true),
    receiver: club => read('receivers/'+club),
    setReceiver: (club,tag) => write('receivers/'+club,tag,true),
    insert: row => write('orders/'+row.id,row),
    link: (id,url) => write('links/'+id,url),
    async find(id) {
      if (!/^[a-f0-9-]{36}$/.test(id)) return null
      const row = await read('orders/'+id)
      if (!row) return null
      const paid = await read('paid/'+row.club+'/'+id)
      return paid || {...row,url:await read('links/'+id)}
    },
    async confirm(row,txn) {
      const ref = 'transactions/'+createHash('sha256').update(txn).digest('hex')
      try { await write(ref,row.id) }
      catch (error) { if (await read(ref) !== row.id) throw error }
      const path = 'paid/'+row.club+'/'+row.id
      try { await write(path,{...row,url:null,txn,paid_at:Date.now()}) }
      catch (error) { if ((await read(path))?.txn !== txn) throw error }
    },
    async bookings(club) {
      const rows = []
      let cursor
      do {
        const page = await client.list({prefix:'paid/'+club+'/',cursor,limit:20})
        rows.push(...await Promise.all(page.blobs.map(b=>read(b.pathname.slice(0,-5)))))
        cursor = page.cursor
      } while (cursor)
      return rows.filter(Boolean).sort((a,b)=>b.paid_at-a.paid_at)
    }
  }
}
