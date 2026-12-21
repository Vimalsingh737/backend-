import { Tweet } from "../models/tweet.model.js"
import { User } from "../models/user.model.js"
import { Like } from "../models/like.model.js"
import { ApiError } from "../utils/ApiError.js"
import { ApiResponse } from "../utils/ApiResponse.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import {
    validateId, requiredText, getPagination, publicUserFields
} from "../utils/validate.js"

const createTweet = asyncHandler(async (req, res) => {
    const content = requiredText(req.body?.content, "Tweet")
    const tweet = await Tweet.create({
        content,
        owner: req.user._id
    })
    await tweet.populate("owner", publicUserFields)

    return res.status(201).json(
        new ApiResponse(201, tweet, "Tweet created successfully")
    )
})

const getUserTweets = asyncHandler(async (req, res) => {
    const { userId } = req.params
    validateId(userId, "user ID")
    if (!await User.exists({ _id: userId })) {
        throw new ApiError(404, "User not found")
    }

    const { page, limit, skip } = getPagination(req.query)
    const [tweets, totalTweets] = await Promise.all([
        Tweet.find({ owner: userId })
            .populate("owner", publicUserFields)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),
        Tweet.countDocuments({ owner: userId })
    ])

    return res.status(200).json(new ApiResponse(200, {
        tweets, totalTweets, page, limit,
        totalPages: Math.ceil(totalTweets / limit)
    }, "Tweets fetched successfully"))
})

const updateTweet = asyncHandler(async (req, res) => {
    const { tweetId } = req.params
    validateId(tweetId, "tweet ID")
    const content = requiredText(req.body?.content, "Tweet")

    const tweet = await Tweet.findOneAndUpdate(
        { _id: tweetId, owner: req.user._id },
        { $set: { content } },
        { new: true, runValidators: true }
    ).populate("owner", publicUserFields)

    if (!tweet) throw new ApiError(404, "Tweet not found or access denied")

    return res.status(200).json(
        new ApiResponse(200, tweet, "Tweet updated successfully")
    )
})

const deleteTweet = asyncHandler(async (req, res) => {
    const { tweetId } = req.params
    validateId(tweetId, "tweet ID")

    const tweet = await Tweet.findOneAndDelete({
        _id: tweetId, owner: req.user._id
    })
    if (!tweet) throw new ApiError(404, "Tweet not found or access denied")

    await Like.deleteMany({ tweet: tweetId })
    return res.status(200).json(
        new ApiResponse(200, {}, "Tweet deleted successfully")
    )
})

export { createTweet, getUserTweets, updateTweet, deleteTweet }