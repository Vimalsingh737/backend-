import multer from "multer"
import { randomUUID } from "node:crypto"
import { tmpdir } from "node:os"
import { extname } from "node:path"
import { ApiError } from "../utils/ApiError.js"

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, tmpdir())
    },

    filename: (req, file, cb) => {
        cb(
            null,
            randomUUID() + extname(file.originalname)
        )
    }
})

const fileFilter = (req, file, cb) => {
    if (file.fieldname === "videoFile") {
        if (!file.mimetype.startsWith("video/")) {
            return cb(new ApiError(400, "Only video files are allowed"))
        }
    } else {
        if (!file.mimetype.startsWith("image/")) {
            return cb(new ApiError(400, "Only image files are allowed"))
        }
    }

    cb(null, true)
}

export const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 2
    }
})

export const videoUpload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 100 * 1024 * 1024,
        files: 2
    }
})