import express from 'express'
import { payments } from '../../payments.mjs'
import { blobStore } from '../../blob-store.mjs'

const app = express()
app.use('/api/infinitepay', payments(process.env, fetch, blobStore()))
export default app
