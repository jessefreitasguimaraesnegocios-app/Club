import express from 'express'
import { payments } from './payments.mjs'
const app = express()
app.use('/api/infinitepay', payments(process.env))
app.use(express.static('dist'))
app.listen(Number(process.env.PORT || 3000))
