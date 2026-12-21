import { isValidObjectId } from "mongoose"
import { Video } from "../models/video.model.js"
import { User } from "../models/user.model.js"
import { ApiError } from "../utils/ApiError.js"
import { ApiResponse } from "../utils/ApiResponse.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import { Comment } from "../models/comment.model.js"
import { Like } from "../models/like.model.js"
import { Playlist } from "../models/playlist.model.js"
import {
    uploadOnCloudinary,
    deleteFromCloudinary,
    removeLocalFile
} from "../utils/cloudinary.js"


const validateVideoId = (videoId) => {
    if (!isValidObjectId(videoId)) {
        throw new ApiError(400, "Invalid video ID")
    }
}


const cleanupUploads = async (req) => {
    const files = [
        ...Object.values(req.files || {}).flat(),
        req.file
    ].filter(Boolean)

    await Promise.all(
        files.map((file) => removeLocalFile(file.path))
    )
}


// 1. GET ALL VIDEOS

const getAllVideos = asyncHandler(async (req, res) => {

    const {
        page = 1,
        limit = 10,
        query,
        sortBy = "createdAt",
        sortType = "desc",
        userId
    } = req.query

    const currentPage = Number(page)
    const pageSize = Number(limit)

    if (
        !Number.isSafeInteger(currentPage) ||
        currentPage < 1 ||
        !Number.isSafeInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 100
    ) {
        throw new ApiError(400, "Invalid page or limit")
    }

    const filter = {
        isPublished: true
    }

    // Search by title or description

    if (query !== undefined) {

        if (typeof query !== "string" || query.length > 100) {
            throw new ApiError(400, "Invalid search query")
        }

        const escapedQuery = query.trim().replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
        )

        filter.$or = [
            {
                title: {
                    $regex: escapedQuery,
                    $options: "i"
                }
            },
            {
                description: {
                    $regex: escapedQuery,
                    $options: "i"
                }
            }
        ]
    }

    // Filter videos by owner

    if (userId !== undefined) {

        if (
            typeof userId !== "string" ||
            !isValidObjectId(userId)
        ) {
            throw new ApiError(400, "Invalid user ID")
        }

        filter.owner = userId

        // An owner can also see their unpublished videos

        if (userId === req.user._id.toString()) {
            delete filter.isPublished
        }
    }

    // Sorting

    const allowedSortFields = [
        "createdAt",
        "views",
        "title",
        "duration"
    ]

    if (!allowedSortFields.includes(sortBy)) {
        throw new ApiError(400, "Invalid sorting field")
    }

    if (!["asc", "desc"].includes(sortType)) {
        throw new ApiError(400, "Invalid sorting order")
    }

    const sortOrder = sortType === "asc" ? 1 : -1

    const skip = (currentPage - 1) * pageSize

    if (!Number.isSafeInteger(skip)) {
        throw new ApiError(400, "Invalid page number")
    }

    // Fetch videos and total count

    const [videos, totalVideos] = await Promise.all([

        Video.find(filter)
            .select("-videoPublicId -thumbnailPublicId")
            .populate("owner", "username fullName avatar")
            .sort({
                [sortBy]: sortOrder,
                _id: sortOrder
            })
            .skip(skip)
            .limit(pageSize),

        Video.countDocuments(filter)
    ])

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                videos,
                totalVideos,
                page: currentPage,
                limit: pageSize,
                totalPages: Math.ceil(totalVideos / pageSize)
            },
            "Videos fetched successfully"
        )
    )
})


// 2. PUBLISH A VIDEO

const publishAVideo = asyncHandler(async (req, res) => {

    let uploadedVideo = null
    let uploadedThumbnail = null
    let saved = false

    try {

        const { title, description } = req.body || {}

        if (
            typeof title !== "string" ||
            !title.trim() ||
            typeof description !== "string" ||
            !description.trim()
        ) {
            throw new ApiError(
                400,
                "Title and description are required"
            )
        }

        const videoLocalPath =
            req.files?.videoFile?.[0]?.path

        const thumbnailLocalPath =
            req.files?.thumbnail?.[0]?.path

        if (!videoLocalPath) {
            throw new ApiError(400, "Video file is required")
        }

        if (!thumbnailLocalPath) {
            throw new ApiError(400, "Thumbnail is required")
        }

        // Upload video

        uploadedVideo = await uploadOnCloudinary(
            videoLocalPath,
            "video"
        )

        const duration = Number(uploadedVideo?.duration)

        if (
            !uploadedVideo?.secure_url ||
            !uploadedVideo?.public_id ||
            !Number.isFinite(duration) ||
            duration <= 0
        ) {
            throw new ApiError(502, "Video upload failed")
        }

        // Upload thumbnail

        uploadedThumbnail = await uploadOnCloudinary(
            thumbnailLocalPath,
            "image"
        )

        if (
            !uploadedThumbnail?.secure_url ||
            !uploadedThumbnail?.public_id
        ) {
            throw new ApiError(502, "Thumbnail upload failed")
        }

        // Store data in MongoDB

        const video = await Video.create({
            title: title.trim(),
            description: description.trim(),

            videoFile: uploadedVideo.secure_url,
            videoPublicId: uploadedVideo.public_id,

            thumbnail: uploadedThumbnail.secure_url,
            thumbnailPublicId: uploadedThumbnail.public_id,

            duration,
            owner: req.user._id,
            isPublished: true
        })

        saved = true

        return res.status(201).json(
            new ApiResponse(
                201,
                video,
                "Video published successfully"
            )
        )

    } finally {

        await cleanupUploads(req)

        // Delete partially uploaded assets if creation failed

        if (!saved) {
            await Promise.all([
                deleteFromCloudinary(
                    uploadedVideo?.public_id,
                    "video"
                ),
                deleteFromCloudinary(
                    uploadedThumbnail?.public_id,
                    "image"
                )
            ])
        }
    }
})


// 3. GET VIDEO BY ID

const getVideoById = asyncHandler(async (req, res) => {

    const { videoId } = req.params

    validateVideoId(videoId)

    // Find video and increment views atomically

    const video = await Video.findOneAndUpdate(
        {
            _id: videoId,
            $or: [
                { isPublished: true },
                { owner: req.user._id }
            ]
        },
        {
            $inc: { views: 1 }
        },
        {
            new: true
        }
    )
        .select("-videoPublicId -thumbnailPublicId")
        .populate("owner", "username fullName avatar")

    if (!video) {
        throw new ApiError(
            404,
            "Video not found or unavailable"
        )
    }

    // Add video to user's watch history

    await User.findByIdAndUpdate(
        req.user._id,
        {
            $addToSet: {
                watchHistory: video._id
            }
        }
    )

    return res.status(200).json(
        new ApiResponse(
            200,
            video,
            "Video fetched successfully"
        )
    )
})


// 4. UPDATE VIDEO

const updateVideo = asyncHandler(async (req, res) => {

    let uploadedThumbnail = null
    let saved = false

    try {

        const { videoId } = req.params
        const { title, description } = req.body || {}

        validateVideoId(videoId)

        const video = await Video.findById(videoId)

        if (!video) {
            throw new ApiError(404, "Video not found")
        }

        // Only the owner can update the video

        if (video.owner.toString() !== req.user._id.toString()) {
            throw new ApiError(403, "You cannot update this video")
        }

        if (
            title === undefined &&
            description === undefined &&
            !req.file
        ) {
            throw new ApiError(400, "No updates provided")
        }

        if (title !== undefined) {

            if (typeof title !== "string" || !title.trim()) {
                throw new ApiError(400, "Invalid title")
            }

            video.title = title.trim()
        }

        if (description !== undefined) {

            if (
                typeof description !== "string" ||
                !description.trim()
            ) {
                throw new ApiError(400, "Invalid description")
            }

            video.description = description.trim()
        }

        const oldThumbnailPublicId = video.thumbnailPublicId

        // Update thumbnail if a new file is provided

        if (req.file?.path) {

            uploadedThumbnail = await uploadOnCloudinary(
                req.file.path,
                "image"
            )

            if (
                !uploadedThumbnail?.secure_url ||
                !uploadedThumbnail?.public_id
            ) {
                throw new ApiError(
                    502,
                    "Thumbnail upload failed"
                )
            }

            video.thumbnail = uploadedThumbnail.secure_url

            video.thumbnailPublicId =
                uploadedThumbnail.public_id
        }

        await video.save()

        saved = true

        // Delete the old thumbnail only after saving changes

        if (uploadedThumbnail) {

            await deleteFromCloudinary(
                oldThumbnailPublicId,
                "image"
            )
        }

        return res.status(200).json(
            new ApiResponse(
                200,
                video,
                "Video updated successfully"
            )
        )

    } finally {

        await cleanupUploads(req)

        if (!saved && uploadedThumbnail) {

            await deleteFromCloudinary(
                uploadedThumbnail.public_id,
                "image"
            )
        }
    }
})


// 5. DELETE VIDEO

const deleteVideo = asyncHandler(async (req, res) => {

    const { videoId } = req.params

    validateVideoId(videoId)

    // Delete only if the authenticated user is the owner
    const video = await Video.findOneAndDelete({
        _id: videoId,
        owner: req.user._id
    })

    if (!video) {
        throw new ApiError(
            404,
            "Video not found or access denied"
        )
    }

    // Delete media from Cloudinary
    await Promise.all([
        deleteFromCloudinary(video.videoPublicId, "video"),
        deleteFromCloudinary(video.thumbnailPublicId, "image")
    ])

    // NEW: Find all comments associated with the video
    const commentIds = await Comment.distinct("_id", {
        video: video._id
    })

    // NEW: Clean up all related database records
    await Promise.all([

        Like.deleteMany({
            $or: [
                { video: video._id },
                { comment: { $in: commentIds } }
            ]
        }),

        Comment.deleteMany({
            video: video._id
        }),

        Playlist.updateMany(
            { videos: video._id },
            { $pull: { videos: video._id } }
        ),

        User.updateMany(
            { watchHistory: video._id },
            { $pull: { watchHistory: video._id } }
        )
    ])

    return res.status(200).json(
        new ApiResponse(
            200,
            {},
            "Video deleted successfully"
        )
    )
})

// 6. TOGGLE PUBLISH STATUS

const togglePublishStatus = asyncHandler(async (req, res) => {

    const { videoId } = req.params

    validateVideoId(videoId)

    const video = await Video.findById(videoId)

    if (!video) {
        throw new ApiError(404, "Video not found")
    }

    // Verify ownership

    if (video.owner.toString() !== req.user._id.toString()) {
        throw new ApiError(
            403,
            "You cannot change this video's status"
        )
    }

    video.isPublished = !video.isPublished

    await video.save()

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                videoId: video._id,
                isPublished: video.isPublished
            },
            video.isPublished
                ? "Video published successfully"
                : "Video unpublished successfully"
        )
    )
})


export {
    getAllVideos,
    publishAVideo,
    getVideoById,
    updateVideo,
    deleteVideo,
    togglePublishStatus
}