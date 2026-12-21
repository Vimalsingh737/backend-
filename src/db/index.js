import mongoose from "mongoose"
import { DB_NAME } from "../constants.js"

const connectDB = async () => {
    if (!process.env.MONGODB_URI) {
        throw new Error("MONGODB_URI is required")
    }
    const connection = await mongoose.connect(process.env.MONGODB_URI, {
        dbName: DB_NAME
    })
    console.log("MongoDB connected:", connection.connection.host)
    return connection
}

export default connectDB