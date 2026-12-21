import { ApiError } from "./ApiError.js"
import { Video } from "../models/video.model.js"

export const validateId = (id, label = "ID") => {
    if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) {
        throw new ApiError(400, `Invalid ${label}`)
    }
    return id
}

export const requiredText = (value, label, maxLength = 5000) => {
    if (typeof value !== "string" || !value.trim()) {
        throw new ApiError(400, `${label} is required`)
    }
    const text = value.trim()
    if (text.length > maxLength) {
        throw new ApiError(400, `${label} must be at most ${maxLength} characters`)
    }
    return text
}

export const getPagination = (query = {}) => {
    const { page = "1", limit = "10" } = query
    const validNumber = (value) => typeof value === "string" && /^\d+$/.test(value)
    if (!validNumber(page) || !validNumber(limit)) {
        throw new ApiError(400, "Invalid page or limit")
    }
    const currentPage = Number(page)
    const pageSize = Number(limit)
    const skip = (currentPage - 1) * pageSize
    if (!Number.isSafeInteger(currentPage) || currentPage < 1
        || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100
        || !Number.isSafeInteger(skip)) {
        throw new ApiError(400, "Invalid page or limit")
    }
    return { page: currentPage, limit: pageSize, skip }
}

export const publicUserFields = "username fullName avatar"

export const videoVisibility = (userId) => ({
    $or: [{ isPublished: true }, { owner: userId }]
})

export const requireVisibleVideo = async (videoId, userId) => {
    validateId(String(videoId ?? ""), "video ID")
    const video = await Video.findOne({
        _id: videoId,
        ...videoVisibility(userId)
    }).select("_id")
    if (!video) throw new ApiError(404, "Video not found or unavailable")
    return video
}