# Product Specification: Mermaid Image API

## Overview
A serverless API on Cloudflare Workers that converts Mermaid diagram text into SVG or PNG images.

## Core Features
- **Mermaid to SVG**: Transform Mermaid text into SVG.
- **Mermaid to PNG**: Transform Mermaid text into PNG.
- **RESTful API**: POST /render (JSON body) and GET /render/:format/:encodedCode.
- **Theme Support**: default, forest, dark, neutral.

## Target Endpoints
- POST /render: { "code": "graph TD; A-->B", "format": "svg|png", "theme": "default" }
- GET /render/svg/:encodedCode?theme=default
- GET /render/png/:encodedCode?theme=default
