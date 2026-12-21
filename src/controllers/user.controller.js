import {asyncHandler} from "../utils/asyncHandler.js";
import {ApiError}  from "../utils/ApiError.js"
import{User} from "../models/user.model.js"
import {
    uploadOnCloudinary,
    deleteFromCloudinary,
    removeLocalFile
} from "../utils/cloudinary.js"
import { ApiResponse } from "../utils/ApiResponse.js";
import jwt from "jsonwebtoken";
import mongoose from "mongoose"

const generateAccessAndRefereshTokens = async(userId) =>{
    try {
        const user = await User.findById(userId)
        const accessToken = user.generateAccessToken()
        const refreshToken = user.generateRefreshToken()

        user.refreshToken = refreshToken
        await user.save({ validateBeforeSave: false })

        return {accessToken, refreshToken}


    } catch (error) {
        throw new ApiError(500, "Something went wrong while generating referesh and access token")
    }
}

const registerUser = asyncHandler(async (req, res) => {
    const avatarPath = req.files?.avatar?.[0]?.path
    const coverPath = req.files?.coverImage?.[0]?.path
    let avatar = null
    let cover = null
    let saved = false

    try {
        const { fullName, email, username, password } = req.body || {}

        if ([fullName, email, username, password].some(
            field => typeof field !== "string" || !field.trim()
        )) {
            throw new ApiError(400, "All fields are required")
        }
        if (Buffer.byteLength(password, "utf8") > 72) {
            throw new ApiError(400, "Password exceeds bcrypt's 72-byte limit")
        }

        const normalizedEmail = email.trim().toLowerCase()
        const normalizedUsername = username.trim().toLowerCase()
        const existedUser = await User.findOne({
            $or: [
                { username: normalizedUsername },
                { email: normalizedEmail }
            ]
        })
        if (existedUser) {
            throw new ApiError(409, "User with email or username already exists")
        }

        if (!avatarPath) throw new ApiError(400, "Avatar file is required")

        avatar = await uploadOnCloudinary(avatarPath, "image")
        if (!avatar?.secure_url || !avatar?.public_id) {
            throw new ApiError(502, "Avatar upload failed")
        }

        if (coverPath) {
            cover = await uploadOnCloudinary(coverPath, "image")
            if (!cover?.secure_url || !cover?.public_id) {
                throw new ApiError(502, "Cover image upload failed")
            }
        }

        const user = await User.create({
            fullName: fullName.trim(),
            email: normalizedEmail,
            username: normalizedUsername,
            password,
            avatar: avatar.secure_url,
            avatarPublicId: avatar.public_id,
            coverImage: cover?.secure_url || "",
            coverImagePublicId: cover?.public_id || ""
        })
        saved = true

        const createdUser = await User.findById(user._id)
            .select("-password -refreshToken -avatarPublicId -coverImagePublicId")

        return res.status(201).json(
            new ApiResponse(201, createdUser, "User registered successfully")
        )
    } finally {
        await Promise.all([removeLocalFile(avatarPath), removeLocalFile(coverPath)])
        if (!saved) {
            await Promise.all([
                deleteFromCloudinary(avatar?.public_id, "image"),
                deleteFromCloudinary(cover?.public_id, "image")
            ])
        }
    }
})
const loginUser = asyncHandler(async (req, res) =>{
    // req body -> data
    // username or email
    //find the user
    //password check
    //access and referesh token
    //send cookie

    const {email, username, password} = req.body || {}

    if (typeof password !== "string" || !password) {
        throw new ApiError(400, "Password is required")
    }

    const conditions = []

    if (typeof username === "string" && username.trim()) {
        conditions.push({username: username.trim().toLowerCase()})
    }

    if (typeof email === "string" && email.trim()) {
        conditions.push({email: email.trim().toLowerCase()})
    }

    if (conditions.length === 0) {
        throw new ApiError(400, "username or email is required")
    }

    const user = await User.findOne({ $or: conditions })

    if (!user) {
        throw new ApiError(404, "User does not exist")
    }

   const isPasswordValid = await user.isPasswordCorrect(password)

   if (!isPasswordValid) {
    throw new ApiError(401, "Invalid user credentials")
    }

   const {accessToken, refreshToken} = await generateAccessAndRefereshTokens(user._id)

    const loggedInUser = await User.findById(user._id).select("-password -refreshToken")

    const options = {
        httpOnly: true,
        secure: true
    }

    return res
    .status(200)
    .cookie("accessToken", accessToken, options)
    .cookie("refreshToken", refreshToken, options)
    .json(
        new ApiResponse(
            200, 
            {
                user: loggedInUser, accessToken, refreshToken
            },
            "User logged In Successfully"
        )
    )

})
const logoutUser = asyncHandler(async(req, res) => {
    await User.findByIdAndUpdate(
        req.user._id,
        {
            $unset: {
                refreshToken: 1 // this removes the field from document
            }
        },
        {
            returnDocument: "after"
        }
    )

    const options = {
        httpOnly: true,
        secure: true
    }

    return res
    .status(200)
    .clearCookie("accessToken", options)
    .clearCookie("refreshToken", options)
    .json(new ApiResponse(200, {}, "User logged Out"))
})
const refreshAccessToken = asyncHandler(async (req, res) => {
    const incomingRefreshToken = req.cookies?.refreshToken || req.body?.refreshToken

    if (!incomingRefreshToken) {
        throw new ApiError(401, "unauthorized request")
    }

    try {
        const decodedToken = jwt.verify(
            incomingRefreshToken,
            process.env.REFRESH_TOKEN_SECRET
        )
    
        const user = await User.findById(decodedToken?._id)
    
        if (!user) {
            throw new ApiError(401, "Invalid refresh token")
        }
    
        if (incomingRefreshToken !== user?.refreshToken) {
            throw new ApiError(401, "Refresh token is expired or used")
            
        }
    
        const options = {
            httpOnly: true,
            secure: true
        }
    
       const { accessToken, refreshToken: newRefreshToken } =
    await generateAccessAndRefereshTokens(user._id)
    
        return res
        .status(200)
        .cookie("accessToken", accessToken, options)
        .cookie("refreshToken", newRefreshToken, options)
        .json(
            new ApiResponse(
                200, 
                {accessToken, refreshToken: newRefreshToken},
                "Access token refreshed"
            )
        )
    } catch (error) {
        throw new ApiError(401, error?.message || "Invalid refresh token")
    }

})

const changeCurrentPassword = asyncHandler(async(req, res) => {
    const {oldPassword, newPassword} = req.body || {}
    if (Buffer.byteLength(newPassword, "utf8") > 72) {
    throw new ApiError(400, "Password exceeds 72 bytes")
     }

    if (
        typeof oldPassword !== "string" ||
        !oldPassword.trim() ||
        typeof newPassword !== "string" ||
        !newPassword.trim()
    ) {
        throw new ApiError(400, "Both passwords are required")
    }

    const user = await User.findById(req.user?._id)

    if (!user) {
        throw new ApiError(404, "User not found")
    }

    const isPasswordCorrect = await user.isPasswordCorrect(oldPassword)

    if (!isPasswordCorrect) {
        throw new ApiError(400, "Invalid old password")
    }

    user.password = newPassword
    user.refreshToken = undefined
    await user.save()

    return res
    .status(200)
    .json(new ApiResponse(200, {}, "Password changed successfully"))
})


const getCurrentUser = asyncHandler(async(req, res) => {
    return res
    .status(200)
    .json(new ApiResponse(
        200,
        req.user,
        "User fetched successfully"
    ))
})

const updateAccountDetails = asyncHandler(async(req, res) => {
    const {fullName, email} = req.body || {}

    if (
        typeof fullName !== "string" ||
        !fullName.trim() ||
        typeof email !== "string" ||
        !email.trim()
    ) {
        throw new ApiError(400, "All fields are required")
    }

    const user = await User.findByIdAndUpdate(
        req.user?._id,
        {
            $set: {
                fullName,
                email: email
            }
        },
        {new: true, runValidators: true}
        
    ).select("-password -refreshToken")

    return res
    .status(200)
    .json(new ApiResponse(200, user, "Account details updated successfully"))
});

const updateProfileImage = async (req, res, field, publicIdField) => {
    const localPath = req.file?.path
    let uploaded = null
    let saved = false

    try {
        if (!localPath) throw new ApiError(400, "Image file is missing")

        const currentUser = await User.findById(req.user._id)
        if (!currentUser) throw new ApiError(404, "User not found")

        uploaded = await uploadOnCloudinary(localPath, "image")
        if (!uploaded?.secure_url || !uploaded?.public_id) {
            throw new ApiError(502, "Image upload failed")
        }

        const updatedUser = await User.findOneAndUpdate(
            {
                _id: currentUser._id,
                [field]: currentUser[field] === undefined
                    ? { $exists: false }
                    : currentUser[field]
            },
            {
                $set: {
                    [field]: uploaded.secure_url,
                    [publicIdField]: uploaded.public_id
                }
            },
            { new: true, runValidators: true }
        ).select("-password -refreshToken -avatarPublicId -coverImagePublicId")

        if (!updatedUser) {
            throw new ApiError(409, "Image changed by another request; try again")
        }
        saved = true

        const previousId = currentUser[publicIdField]
        if (previousId && previousId !== uploaded.public_id) {
            await deleteFromCloudinary(previousId, "image")
        }

        return res.status(200).json(
            new ApiResponse(200, updatedUser, "Profile image updated successfully")
        )
    } finally {
        await removeLocalFile(localPath)
        if (!saved) {
            await deleteFromCloudinary(uploaded?.public_id, "image")
        }
    }
}

const updateUserAvatar = asyncHandler(async (req, res) => {
    return updateProfileImage(req, res, "avatar", "avatarPublicId")
})

const updateUserCoverImage = asyncHandler(async (req, res) => {
    return updateProfileImage(req, res, "coverImage", "coverImagePublicId")
})
const getUserChannelProfile = asyncHandler(async(req, res) => {
    const {username} = req.params

    if (!username?.trim()) {
        throw new ApiError(400, "username is missing")
    }

    const channel = await User.aggregate([
        {
            $match: {
                username: username?.toLowerCase()
            }
        },
        {
            $lookup: {
                from: "subscriptions",
                localField: "_id",
                foreignField: "channel",
                as: "subscribers"
            }
        },
        {
            $lookup: {
                from: "subscriptions",
                localField: "_id",
                foreignField: "subscriber",
                as: "subscribedTo"
            }
        },
        {
            $addFields: {
                subscribersCount: {
                    $size: "$subscribers"
                },
                channelsSubscribedToCount: {
                    $size: "$subscribedTo"
                },
                isSubscribed: {
                    $cond: {
                        if: {$in: [req.user?._id, "$subscribers.subscriber"]},
                        then: true,
                        else: false
                    }
                }
            }
        },
        {
            $project: {
                fullName: 1,
                username: 1,
                subscribersCount: 1,
                channelsSubscribedToCount: 1,
                isSubscribed: 1,
                avatar: 1,
                coverImage: 1,
                

            }
        }
    ])

    if (!channel?.length) {
        throw new ApiError(404, "channel does not exists")
    }

    return res
    .status(200)
    .json(
        new ApiResponse(200, channel[0], "User channel fetched successfully")
    )
})
const getWatchHistory = asyncHandler(async(req, res) => {
    const user = await User.aggregate([
        {
            $match: {
                _id: new mongoose.Types.ObjectId(req.user._id)
            }
        },
        {
            $lookup: {
                from: "videos",
                localField: "watchHistory",
                foreignField: "_id",
                as: "watchHistory",
                pipeline: [
                    {
                        $match: {
                            $or: [
                                { isPublished: true },
                                { owner: req.user._id }
                            ]
                        }
                    },
                    {
                        $project: {
                            videoPublicId: 0,
                            thumbnailPublicId: 0
                        }
                    },
                    {
                        $lookup: {
                            from: "users",
                            localField: "owner",
                            foreignField: "_id",
                            as: "owner",
                            pipeline: [
                                {
                                    $project: {
                                        fullName: 1,
                                        username: 1,
                                        avatar: 1
                                    }
                                }
                            ]
                        }
                    },
                    {
                        $addFields:{
                            owner:{
                                $first: "$owner"
                            }
                        }
                    }
                ]
            }
        }
    ])

    return res
    .status(200)
    .json(
        new ApiResponse(
            200,
            user[0]?.watchHistory || [],
            "Watch history fetched successfully"
        )
    )
})


export{
    registerUser,
    loginUser,
    logoutUser,
    refreshAccessToken,
    changeCurrentPassword,
    getCurrentUser,
    updateAccountDetails,
    updateUserAvatar,
    updateUserCoverImage,
    getUserChannelProfile,
    getWatchHistory

}