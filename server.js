const express = require('express');
const { Octokit } = require('@octokit/rest');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(cors());

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_OWNER = process.env.GITHUB_OWNER || "hgt-vortex-cloud";
const GITHUB_REPO = process.env.GITHUB_REPO || "vortex-backend";

if (!GITHUB_TOKEN) {
    console.error("WARNING: GITHUB_TOKEN environment variable is not set!");
}

const octokit = new Octokit({ auth: GITHUB_TOKEN });

app.get('/', (req, res) => {
    res.json({ success: true, message: "Vortex Backend is running smart and active!" });
});

app.post('/api/publish', async (req, res) => {
    try {
        const { fileName, htmlContent } = req.body;
        
        if (!fileName || !htmlContent) {
            return res.status(400).json({ success: false, message: "Missing fileName or htmlContent in request body." });
        }

        const path = `apps/${fileName}`;
        let existingSha = null;
        let existingContentBase64 = null;

        // Step 1: Check if the file already exists on GitHub
        try {
            const existingFile = await octokit.repos.getContent({
                owner: GITHUB_OWNER,
                repo: GITHUB_REPO,
                path: path,
            });
            existingSha = existingFile.data.sha;
            existingContentBase64 = existingFile.data.content; // Usually base64 encoded with newlines
        } catch (error) {
            // File does not exist yet; this is a brand new file creation
        }

        const newContentBase64 = Buffer.from(htmlContent).toString('base64');

        // Step 2: Smart comparison (check if content is identical)
        if (existingContentBase64) {
            // Clean up newlines returned by GitHub API for accurate comparison
            const cleanExisting = existingContentBase64.replace(/\s/g, '');
            const cleanNew = newContentBase64.replace(/\s/g, '');

            if (cleanExisting === cleanNew) {
                return res.json({
                    success: true,
                    upToDate: true,
                    committed: false,
                    message: "Everything is up to date. No changes detected.",
                    url: `https://${GITHUB_OWNER}.github.io/${GITHUB_REPO}/${path}`
                });
            }
        }

        // Step 3: Commit/Push update or creation if content changed or is new
        await octokit.repos.createOrUpdateFileContents({
            owner: GITHUB_OWNER,
            repo: GITHUB_REPO,
            path: path,
            message: existingSha ? `Update app: ${fileName}` : `Publish new app: ${fileName}`,
            content: newContentBase64,
            sha: existingSha,
        });

        const liveUrl = `https://${GITHUB_OWNER}.github.io/${GITHUB_REPO}/${path}`;

        return res.json({
            success: true,
            upToDate: false,
            committed: true,
            message: "Changes committed successfully and pushed to the cloud!",
            url: liveUrl
        });

    } catch (error) {
        console.error("Publishing error:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Vortex backend server running smartly on port ${PORT}`);
});
