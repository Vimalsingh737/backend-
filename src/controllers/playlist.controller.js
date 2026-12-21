import { Playlist } from "../models/playlist.model.js"
import { User } from "../models/user.model.js"
import { ApiError } from "../utils/ApiError.js"
import { ApiResponse } from "../utils/ApiResponse.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import {
    validateId, requiredText, getPagination, publicUserFields,
    requireVisibleVideo, videoVisibility
} from "../utils/validate.js"

const populatePlaylist = (query, userId) => query
    .populate("owner", publicUserFields)
    .populate({
        path: "videos",
        match: videoVisibility(userId),
        select: "-videoPublicId -thumbnailPublicId",
        populate: { path: "owner", select: publicUserFields }
    })

const createPlaylist = asyncHandler(async (req, res) => {
    const name = requiredText(req.body?.name, "Playlist name", 150)
    const description = requiredText(req.body?.description, "Description")

    const playlist = await Playlist.create({
        name, description, owner: req.user._id, videos: []
    })

    return res.status(201).json(
        new ApiResponse(201, playlist, "Playlist created successfully")
    )
})

const getUserPlaylists = asyncHandler(async (req, res) => {
    const { userId } = req.params
    validateId(userId, "user ID")
    if (!await User.exists({ _id: userId })) {
        throw new ApiError(404, "User not found")
    }

    const { page, limit, skip } = getPagination(req.query)
    const [playlists, totalPlaylists] = await Promise.all([
        populatePlaylist(
            Playlist.find({ owner: userId })
                .sort({ createdAt: -1, _id: -1 })
                .skip(skip).limit(limit),
            req.user._id
        ),
        Playlist.countDocuments({ owner: userId })
    ])

    return res.status(200).json(new ApiResponse(200, {
        playlists, totalPlaylists, page, limit,
        totalPages: Math.ceil(totalPlaylists / limit)
    }, "Playlists fetched successfully"))
})

const getPlaylistById = asyncHandler(async (req, res) => {
    const { playlistId } = req.params
    validateId(playlistId, "playlist ID")

    const playlist = await populatePlaylist(
        Playlist.findById(playlistId), req.user._id
    )
    if (!playlist) throw new ApiError(404, "Playlist not found")

    return res.status(200).json(
        new ApiResponse(200, playlist, "Playlist fetched successfully")
    )
})

const addVideoToPlaylist = asyncHandler(async (req, res) => {
    const { playlistId, videoId } = req.params
    validateId(playlistId, "playlist ID")
    await requireVisibleVideo(videoId, req.user._id)

    const playlist = await populatePlaylist(
        Playlist.findOneAndUpdate(
            { _id: playlistId, owner: req.user._id },
            { $addToSet: { videos: videoId } },
            { new: true }
        ),
        req.user._id
    )
    if (!playlist) throw new ApiError(404, "Playlist not found or access denied")

    return res.status(200).json(
        new ApiResponse(200, playlist, "Video added to playlist")
    )
})

const removeVideoFromPlaylist = asyncHandler(async (req, res) => {
    const { playlistId, videoId } = req.params
    validateId(playlistId, "playlist ID")
    validateId(videoId, "video ID")

    const playlist = await populatePlaylist(
        Playlist.findOneAndUpdate(
            { _id: playlistId, owner: req.user._id },
            { $pull: { videos: videoId } },
            { new: true }
        ),
        req.user._id
    )
    if (!playlist) throw new ApiError(404, "Playlist not found or access denied")

    return res.status(200).json(
        new ApiResponse(200, playlist, "Video removed from playlist")
    )
})

const deletePlaylist = asyncHandler(async (req, res) => {
    const { playlistId } = req.params
    validateId(playlistId, "playlist ID")

    const playlist = await Playlist.findOneAndDelete({
        _id: playlistId, owner: req.user._id
    })
    if (!playlist) throw new ApiError(404, "Playlist not found or access denied")

    return res.status(200).json(
        new ApiResponse(200, {}, "Playlist deleted successfully")
    )
})

const updatePlaylist = asyncHandler(async (req, res) => {
    const { playlistId } = req.params
    validateId(playlistId, "playlist ID")
    const { name, description } = req.body || {}

    const updates = {}
    if (name !== undefined) updates.name = requiredText(name, "Playlist name", 150)
    if (description !== undefined) {
        updates.description = requiredText(description, "Description")
    }
    if (!Object.keys(updates).length) {
        throw new ApiError(400, "No updates provided")
    }

    const playlist = await populatePlaylist(
        Playlist.findOneAndUpdate(
            { _id: playlistId, owner: req.user._id },
            { $set: updates },
            { new: true, runValidators: true }
        ),
        req.user._id
    )
    if (!playlist) throw new ApiError(404, "Playlist not found or access denied")

    return res.status(200).json(
        new ApiResponse(200, playlist, "Playlist updated successfully")
    )
})

export {
    createPlaylist, getUserPlaylists, getPlaylistById,
    addVideoToPlaylist, removeVideoFromPlaylist, deletePlaylist, updatePlaylist
}