import { v2 as cloudinary } from "cloudinary"
import { unlink } from "node:fs/promises"

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
})

const removeLocalFile = async (localFilePath) => {
    if (!localFilePath) return

    try {
        await unlink(localFilePath)
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error(error.message)
        }
    }
}

const uploadOnCloudinary = async (
    localFilePath,
    resourceType = "auto"
) => {
    try {
        if (!localFilePath) return null

        const response = await cloudinary.uploader.upload(
            localFilePath,
            {
                resource_type: resourceType
            }
        )

        return response
    } catch (error) {
        console.error(error.message)
        return null
    } finally {
        await removeLocalFile(localFilePath)
    }
}

const deleteFromCloudinary = async (
    publicId,
    resourceType = "image"
) => {
    if (!publicId) return null

    try {
        return await cloudinary.uploader.destroy(
            publicId,
            {
                resource_type: resourceType,
                invalidate: true
            }
        )
    } catch (error) {
        console.error(error.message)
        return null
    }
}

export {
    uploadOnCloudinary,
    deleteFromCloudinary,
    removeLocalFile
}