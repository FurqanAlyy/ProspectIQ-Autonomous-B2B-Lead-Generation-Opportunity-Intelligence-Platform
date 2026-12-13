# Push this project to GitHub

Run these commands from the project root. Replace the repository URL and branch name with your own values.

## 1. Check what will be uploaded

```bash
git status --short
git check-ignore .env.local
```

Confirm `.env.local` is ignored and that no API keys, database credentials, private run data, or other secrets appear in the files to be committed. Never force-add `.env.local`.

## 2. Create a GitHub repository

On GitHub, create a new empty repository. If this project already has a local Git repository, do not initialize the GitHub repository with a README, license, or `.gitignore`; that can create an unrelated history.

Copy its HTTPS or SSH repository URL.

## 3. Commit and push

Check the current branch and repository state first:

```bash
git branch --show-current
git status
```

If this directory is not already a Git repository, initialize one and make the first commit:

```bash
git init -b main
git add .
git status --short
git commit -m "Initial ProspectIQ application"
```

Review the staged files from `git status --short` before committing. If Git is already initialized, stage and commit the intended changes instead:

```bash
git add Docs/
# Stage any other application files you intend to publish.
git status --short
git commit -m "Update ProspectIQ documentation"
```

Connect the GitHub repository and push the branch:

```bash
git remote add origin <repository-url>
git push -u origin main
```

If `origin` already exists, inspect it with `git remote -v` and update it only if needed:

```bash
git remote set-url origin <repository-url>
```

For later changes:

```bash
git add <file-or-directory>
git status --short
git commit -m "Describe the change"
git push
```

## 4. Verify the repository

Open the GitHub repository and confirm the expected branch, README, source files, and documentation are present. Check that `.env.local`, credentials, private research data, and generated build folders are absent. If a secret was committed, removing it in a later commit does not make it safe: revoke or rotate that credential, then follow GitHub's guidance for removing sensitive data from repository history.

## Troubleshooting

- **Authentication failed:** Use GitHub's supported browser sign-in, SSH key, or credential manager. GitHub no longer accepts account passwords for Git over HTTPS.
- **`remote origin already exists`:** Run `git remote -v`; use the intended URL or `git remote set-url origin ...`.
- **Push rejected because histories differ:** If the GitHub repository has an initial commit, inspect both histories before reconciling them. Do not force-push over work you need to keep.
- **Branch is not `main`:** Check `git branch --show-current`, then push the actual branch: `git push -u origin <branch>`.
- **Large files:** Do not commit `.next`, `node_modules`, credentials, or database exports. Check `.gitignore` and repository status first.

For GitHub's current instructions, see [Adding locally hosted code to GitHub](https://docs.github.com/en/repositories/creating-and-managing-repositories/adding-locally-hosted-code-to-github).
