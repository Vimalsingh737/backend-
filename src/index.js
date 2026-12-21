import "dotenv/config"
import connectDB from "./db/index.js"
import { app } from "./app.js"

const PORT = process.env.PORT || 8000

connectDB()
    .then(() => {
        const server = app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`)
        })
        server.on("error", (error) => {
            console.error("Server error:", error)
            process.exit(1)
        })
    })
    .catch((error) => {
        console.error("MongoDB connection failed:", error)
        process.exit(1)
    })