# Deployer
<!-- group: Hosting -->

`deployer/` is a small desktop app that puts the web app on a computer for you, either this PC or another machine over SSH. It can place the app behind NordVPN.

## Steps

1. Choose **this PC** or enter `user@host`.
2. Choose whether to run behind NordVPN.
3. Press Deploy. Each step shows its own state.

## How the image arrives

The deployer tries these in order:

1. Pull the published image.
2. If the pull fails, use an image already on the host.
3. If there is none, build from the source bundled with the deployer.

Before building it checks the bundle's checksum, so a damaged download is caught early.

## Result

When it finishes, it gives back the working web and FTP links ([hosted web app](hosted-web-app-and-ftp.md)). The first account you create there becomes the owner.

## When a step fails

The failing step is shown with the reason and a retry. If you ask a coding assistant for help, give it the real error text. Do not rewrite shared history or force-push to fix a deploy.

## Requirements

Docker on the target. For SSH, a user that can run Docker.
