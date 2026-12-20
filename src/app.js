import express from "express"
import cors from "cors"
import cookieParser from "cookie-parser"

import userRouter from "./routes/user.route.js"
import videoRouter from "./routes/video.route.js"

import { removeLocalFile } from "./utils/cloudinary.js"

const app = express()

app.use(
    cors({
        origin: process.env.CORS_ORIGIN,
        credentials: true
    })
)

app.use(express.json({ limit: "16kb" }))

app.use(
    express.urlencoded({
        extended: true,
        limit: "16kb"
    })
)

app.use(express.static("public"))

app.use(cookieParser())


// Routes

app.use("/api/v1/users", userRouter)

app.use("/api/v1/videos", videoRouter)


// Centralized error handling middleware

app.use(async (err, req, res, next) => {

    const files = [
        ...Object.values(req.files || {}).flat(),
        req.file
    ].filter(Boolean)

    await Promise.all(
        files.map(file => removeLocalFile(file.path))
    )

    if (res.headersSent) {
        return next(err)
    }

    let statusCode = err.statusCode || 500
    let message = err.message

    if (
        err.name === "MulterError" ||
        err.name === "ValidationError"
    ) {
        statusCode = 400
    }

    if (err.code === 11000) {
        statusCode = 409
        message = "Duplicate record"
    }

    if (statusCode === 500) {
        console.error(err)
        message = "Internal server error"
    }

    return res.status(statusCode).json({
        success: false,
        statusCode,
        message,
        errors: err.error || []
    })
})

export { app }