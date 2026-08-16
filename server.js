const express = require('express');
const { Octokit } = require('@octokit/rest');
const cors = require('cors');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(cors());

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_OWNER = process.env.GITHUB_OWNER || "hgt-vortex-cloud";

if (!GITHUB_TOKEN) {
    console.error("WARNING: GITHUB_TOKEN environment variable is not set!");
}

const octokit = new Octokit({ auth: GITHUB_TOKEN });

app.get('/', (req, res) => {
    res.json({ success: true, message: "Vortex Cloud Engine is active, automated, and ready!" });
});

app.post('/api/publish', async (req, res) => {
    try {
        const { appName, htmlContent } = req.body;
        
        if (!appName || !htmlContent) {
            return res.status(400).json({ success: false, message: "Missing appName or htmlContent in request body." });
        }

        const repoName = appName.toLowerCase().replace(/[^a-z0-9-_]/g, '-');
        const path = 'index.html';

        let repoExists = true;

        // Step 1: Check if repository exists
        try {
            await octokit.repos.get({ owner: GITHUB_OWNER, repo: repoName });
        } catch (err) {
            repoExists = false;
        }

        // Step 2: Create repository if it doesn't exist
        if (!repoExists) {
            try {
                await octokit.repos.createInOrg({
                    org: GITHUB_OWNER,
                    name: repoName,
                    private: false,
                    auto_init: true,
                    description: `Automatically created and deployed via Vortex Studio IDE`
                });
            } catch (orgErr) {
                // If organization creation fails, try creating for authenticated user
                await octokit.repos.createForAuthenticatedUser({
                    name: repoName,
                    private: false,
                    auto_init: true,
                    description: `Automatically created and deployed via Vortex Studio IDE`
                });
            }
            // Allow GitHub a moment to initialize the repository branch
            await new Promise(resolve => setTimeout(resolve, 4000));
        }

        // Step 3: Check if index.html exists to retrieve its SHA for updating
        let fileSha = null;
        try {
            const existingFile = await octokit.repos.getContent({
                owner: GITHUB_OWNER,
                repo: repoName,
                path: path
            });
            fileSha = existingFile.data.sha;
        } catch (e) {
            // File does not exist yet, safe to proceed with creation
        }

        // Step 4: Commit and push code changes
        const contentBase64 = Buffer.from(htmlContent).toString('base64');
        await octokit.repos.createOrUpdateFileContents({
            owner: GITHUB_OWNER,
            repo: repoName,
            path: path,
            message: fileSha ? `Update app code via Vortex Studio IDE` : `Initial deployment via Vortex Studio IDE`,
            content: contentBase64,
            sha: fileSha
        });

        // Step 5: Enable GitHub Pages (Strict error checking included)
        try {
            await octokit.request('POST /repos/{owner}/{repo}/pages', {
                owner: GITHUB_OWNER,
                repo: repoName,
                source: {
                    branch: 'main',
                    path: '/'
                }
            });
        } catch (pagesErr) {
            // If pages is already configured, GitHub returns a 422 error. We check for that specifically.
            if (pagesErr.status !== 422) {
                return res.status(500).json({ 
                    success: false, 
                    message: `Repository created and code pushed, but failed to enable GitHub Pages: ${pagesErr.message}` 
                });
            }
        }

        const liveUrl = `https://${GITHUB_OWNER}.github.io/${repoName}/`;

        return res.json({
            success: true,
            message: repoExists 
                ? "Existing project updated and pushed to the cloud successfully!" 
                : "New repository created, code deployed, and GitHub Pages enabled successfully!",
            url: liveUrl
        });

    } catch (error) {
        console.error("Publishing automation error:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Vortex backend automated server running on port ${PORT}`);
});
