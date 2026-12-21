import mongoose, {Schema} from "mongoose";


const likeSchema = new Schema({
    video: {
        type: Schema.Types.ObjectId,
        ref: "Video"
    },
    comment: {
        type: Schema.Types.ObjectId,
        ref: "Comment"
    },
    tweet: {
        type: Schema.Types.ObjectId,
        ref: "Tweet"
    },
    likedBy: {
        type: Schema.Types.ObjectId,
        ref: "User"
    },
    
}, {timestamps: true})
for (const field of ["video", "comment", "tweet"]) {
    likeSchema.index(
        { likedBy: 1, [field]: 1 },
        {
            unique: true,
            partialFilterExpression: { [field]: { $type: "objectId" } }
        }
    )
}
export const Like = mongoose.model("Like", likeSchema)