import { Like } from "../models/like.model.js"
import { Video } from "../models/video.model.js"
import { Comment } from "../models/comment.model.js"
import { Tweet } from "../models/tweet.model.js"
import { ApiError } from "../utils/ApiError.js"
import { ApiResponse } from "../utils/ApiResponse.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import {
    validateId, getPagination, requireVisibleVideo,
    publicUserFields
} from "../utils/validate.js"

const toggleLike = async (req, res, field, targetId) => {
    const filter = { [field]: targetId, likedBy: req.user._id }

    const removed = await Like.findOneAndDelete(filter)
    if (removed) {
        return res.status(200).json(
            new ApiResponse(200, { isLiked: false }, "Like removed")
        )
    }

    try {
        await Like.create(filter)
    } catch (error) {
        if (error.code !== 11000) throw error
    }

    return res.status(200).json(
        new ApiResponse(200, { isLiked: true }, "Liked successfully")
    )
}

const toggleVideoLike = asyncHandler(async (req, res) => {
    const { videoId } = req.params
    await requireVisibleVideo(videoId, req.user._id)
    return toggleLike(req, res, "video", videoId)
})

const toggleCommentLike = asyncHandler(async (req, res) => {
    const { commentId } = req.params
    validateId(commentId, "comment ID")

    const comment = await Comment.findById(commentId).select("video")
    if (!comment) throw new ApiError(404, "Comment not found")
    await requireVisibleVideo(comment.video, req.user._id)

    return toggleLike(req, res, "comment", commentId)
})

const toggleTweetLike = asyncHandler(async (req, res) => {
    const { tweetId } = req.params
    validateId(tweetId, "tweet ID")
    if (!await Tweet.exists({ _id: tweetId })) {
        throw new ApiError(404, "Tweet not found")
    }
    return toggleLike(req, res, "tweet", tweetId)
})

const getLikedVideos = asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query)

    const result = await Like.aggregate([
        { $match: { likedBy: req.user._id, video: { $type: "objectId" } } },
        { $sort: { createdAt: -1, _id: -1 } },
        {
            $lookup: {
                from: Video.collection.name,
                localField: "video",
                foreignField: "_id",
                as: "video"
            }
        },
        { $unwind: "$video" },
        {
            $match: {
                $or: [
                    { "video.isPublished": true },
                    { "video.owner": req.user._id }
                ]
            }
        },
        {
            $facet: {
                videos: [
                    { $skip: skip },
                    { $limit: limit },
                    { $replaceRoot: { newRoot: "$video" } },
                    { $project: { videoPublicId: 0, thumbnailPublicId: 0 } }
                ],
                count: [{ $count: "total" }]
            }
        }
    ])

    const videos = result[0]?.videos ?? []
    await Video.populate(videos, { path: "owner", select: publicUserFields })
    const totalVideos = result[0]?.count?.[0]?.total ?? 0

    return res.status(200).json(new ApiResponse(200, {
        videos, totalVideos, page, limit,
        totalPages: Math.ceil(totalVideos / limit)
    }, "Liked videos fetched successfully"))
})

export { toggleCommentLike, toggleTweetLike, toggleVideoLike, getLikedVideos }