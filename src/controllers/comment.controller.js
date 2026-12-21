import { Comment } from "../models/comment.model.js"
import { Like } from "../models/like.model.js"
import { ApiError } from "../utils/ApiError.js"
import { ApiResponse } from "../utils/ApiResponse.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import {
    validateId, requiredText, getPagination,
    requireVisibleVideo, publicUserFields
} from "../utils/validate.js"

const getVideoComments = asyncHandler(async (req, res) => {
    const { videoId } = req.params
    const { page, limit, skip } = getPagination(req.query)

    await requireVisibleVideo(videoId, req.user._id)

    const [comments, totalComments] = await Promise.all([
        Comment.find({ video: videoId })
            .populate("owner", publicUserFields)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),
        Comment.countDocuments({ video: videoId })
    ])

    return res.status(200).json(new ApiResponse(200, {
        comments, totalComments, page, limit,
        totalPages: Math.ceil(totalComments / limit)
    }, "Comments fetched successfully"))
})

const addComment = asyncHandler(async (req, res) => {
    const { videoId } = req.params
    const content = requiredText(req.body?.content, "Comment")
    await requireVisibleVideo(videoId, req.user._id)

    const comment = await Comment.create({
        content,
        video: videoId,
        owner: req.user._id
    })

    await comment.populate("owner", publicUserFields)
    return res.status(201).json(
        new ApiResponse(201, comment, "Comment added successfully")
    )
})

const updateComment = asyncHandler(async (req, res) => {
    const { commentId } = req.params
    validateId(commentId, "comment ID")
    const content = requiredText(req.body?.content, "Comment")

    const comment = await Comment.findOne({
        _id: commentId, owner: req.user._id
    })
    if (!comment) {
        throw new ApiError(404, "Comment not found or access denied")
    }
    await requireVisibleVideo(comment.video, req.user._id)

    comment.content = content
    await comment.save()
    await comment.populate("owner", publicUserFields)

    return res.status(200).json(
        new ApiResponse(200, comment, "Comment updated successfully")
    )
})

const deleteComment = asyncHandler(async (req, res) => {
    const { commentId } = req.params
    validateId(commentId, "comment ID")

    const comment = await Comment.findOneAndDelete({
        _id: commentId, owner: req.user._id
    })
    if (!comment) {
        throw new ApiError(404, "Comment not found or access denied")
    }

    await Like.deleteMany({ comment: commentId })
    return res.status(200).json(
        new ApiResponse(200, {}, "Comment deleted successfully")
    )
})

export { getVideoComments, addComment, updateComment, deleteComment }