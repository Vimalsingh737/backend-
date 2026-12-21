import { User } from "../models/user.model.js"
import { Subscription } from "../models/subscription.model.js"
import { ApiError } from "../utils/ApiError.js"
import { ApiResponse } from "../utils/ApiResponse.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import { validateId, getPagination, publicUserFields } from "../utils/validate.js"

const toggleSubscription = asyncHandler(async (req, res) => {
    const { channelId } = req.params
    validateId(channelId, "channel ID")

    if (channelId.toLowerCase() === String(req.user._id)) {
        throw new ApiError(400, "You cannot subscribe to your own channel")
    }
    if (!await User.exists({ _id: channelId })) {
        throw new ApiError(404, "Channel not found")
    }

    const filter = { subscriber: req.user._id, channel: channelId }
    const removed = await Subscription.findOneAndDelete(filter)
    if (removed) {
        return res.status(200).json(
            new ApiResponse(200, { isSubscribed: false }, "Unsubscribed")
        )
    }

    try {
        await Subscription.create(filter)
    } catch (error) {
        if (error.code !== 11000) throw error
    }

    return res.status(200).json(
        new ApiResponse(200, { isSubscribed: true }, "Subscribed")
    )
})

const getUserChannelSubscribers = asyncHandler(async (req, res) => {
    const { channelId } = req.params
    validateId(channelId, "channel ID")
    if (!await User.exists({ _id: channelId })) {
        throw new ApiError(404, "Channel not found")
    }

    const { page, limit, skip } = getPagination(req.query)
    const [subscriptions, totalSubscribers] = await Promise.all([
        Subscription.find({ channel: channelId })
            .populate("subscriber", publicUserFields)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),
        Subscription.countDocuments({ channel: channelId })
    ])

    return res.status(200).json(new ApiResponse(200, {
        subscribers: subscriptions.map(s => s.subscriber).filter(Boolean),
        totalSubscribers, page, limit,
        totalPages: Math.ceil(totalSubscribers / limit)
    }, "Subscribers fetched successfully"))
})

const getSubscribedChannels = asyncHandler(async (req, res) => {
    const { subscriberId } = req.params
    validateId(subscriberId, "subscriber ID")
    if (!await User.exists({ _id: subscriberId })) {
        throw new ApiError(404, "User not found")
    }

    const { page, limit, skip } = getPagination(req.query)
    const [subscriptions, totalChannels] = await Promise.all([
        Subscription.find({ subscriber: subscriberId })
            .populate("channel", publicUserFields)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),
        Subscription.countDocuments({ subscriber: subscriberId })
    ])

    return res.status(200).json(new ApiResponse(200, {
        channels: subscriptions.map(s => s.channel).filter(Boolean),
        totalChannels, page, limit,
        totalPages: Math.ceil(totalChannels / limit)
    }, "Subscribed channels fetched successfully"))
})

export { toggleSubscription, getUserChannelSubscribers, getSubscribedChannels }