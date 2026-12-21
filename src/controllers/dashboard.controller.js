import { Video } from "../models/video.model.js"
import { Subscription } from "../models/subscription.model.js"
import { Like } from "../models/like.model.js"
import { ApiResponse } from "../utils/ApiResponse.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import { getPagination } from "../utils/validate.js"

const getChannelStats = asyncHandler(async (req, res) => {
    const owner = req.user._id

    const [stats, totalSubscribers, likes] = await Promise.all([
        Video.aggregate([
            { $match: { owner } },
            {
                $group: {
                    _id: null,
                    totalVideos: { $sum: 1 },
                    totalViews: { $sum: "$views" },
                    publishedVideos: {
                        $sum: { $cond: ["$isPublished", 1, 0] }
                    }
                }
            }
        ]),
        Subscription.countDocuments({ channel: owner }),
        Video.aggregate([
            { $match: { owner } },
            {
                $lookup: {
                    from: Like.collection.name,
                    localField: "_id",
                    foreignField: "video",
                    as: "likes"
                }
            },
            { $group: { _id: null, totalLikes: { $sum: { $size: "$likes" } } } }
        ])
    ])

    const { totalVideos = 0, totalViews = 0, publishedVideos = 0 } = stats[0] || {}

    return res.status(200).json(new ApiResponse(200, {
        totalVideos, totalViews, publishedVideos,
        unpublishedVideos: totalVideos - publishedVideos,
        totalSubscribers, totalLikes: likes[0]?.totalLikes ?? 0
    }, "Channel statistics fetched successfully"))
})

const getChannelVideos = asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query)
    const owner = req.user._id

    const [videos, totalVideos] = await Promise.all([
        Video.aggregate([
            { $match: { owner } },
            { $sort: { createdAt: -1, _id: -1 } },
            { $skip: skip },
            { $limit: limit },
            {
                $lookup: {
                    from: Like.collection.name,
                    localField: "_id",
                    foreignField: "video",
                    as: "likes"
                }
            },
            { $set: { likesCount: { $size: "$likes" } } },
            { $project: { likes: 0, videoPublicId: 0, thumbnailPublicId: 0 } }
        ]),
        Video.countDocuments({ owner })
    ])

    return res.status(200).json(new ApiResponse(200, {
        videos, totalVideos, page, limit,
        totalPages: Math.ceil(totalVideos / limit)
    }, "Channel videos fetched successfully"))
})

export { getChannelStats, getChannelVideos }