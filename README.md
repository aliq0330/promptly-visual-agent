# Promptly Visual Agent

Separate automation repository for the Promptly Visual Trend Generator.

## Goal

Every scheduled run will research visual signals, avoid repeated concepts, create an original prompt, generate an image through a provider fallback chain, and save it as a private Promptly draft. It will never publish automatically.

## Architecture

GitHub Actions → trend research → concept/prompt → image provider → persistent image URL → Promptly draft

## Status

Bootstrap skeleton installed. Next: real trend research, image-provider router, and Promptly MCP/API bridge.

## Schedule

Hourly at minute 42, plus manual workflow dispatch.

## Secrets

Store credentials only in GitHub Actions repository secrets. Never commit secrets.
