import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { GoogleAuth } from 'google-auth-library';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

const PORT = process.env.PORT || 8080;
const BACKEND_URL = process.env.BACKEND_URL;

const auth = new GoogleAuth();

console.log(`PORT: ${PORT}`);
console.log(`BACKEND_URL: ${BACKEND_URL}`);

// --------------------------------------------------
// Add Google Cloud Identity Token
// --------------------------------------------------

const addIdentityToken = async (req, res, next) => {
    // Static assets and the SPA must not need a Cloud Run ID token, but
    // proxied API and media requests authenticate against the private backend.
    const needsBackendAuth =
        req.path.startsWith('/api/') ||
        req.path.startsWith('/uploads/');
    if (!needsBackendAuth) {
        return next();
    }

    try {
        console.log(
            'Target audience (BACKEND_URL):',
            BACKEND_URL
        );

        const client =
            await auth.getIdTokenClient(BACKEND_URL);

        console.log(
            'ID token client type:',
            client.constructor.name
        );

        // Explicitly fetch the Google Cloud ID token
        const identityToken =
            await client.idTokenProvider.fetchIdToken(
                BACKEND_URL
            );

        if (!identityToken) {
            throw new Error(
                'Google Identity Token was not generated'
            );
        }

        console.log(
            'Google Identity Token generated successfully'
        );

        // Let Cloud Run authenticate this service-to-service request without
        // replacing the browser's Authorization header. FastAPI still needs
        // that header for the application's own JWT-protected endpoints.
        req.headers['x-serverless-authorization'] =
            `Bearer ${identityToken}`;

        next();

    } catch (error) {

        console.error(
            '========== ID TOKEN ERROR =========='
        );
        console.error('name:', error.name);
        console.error('message:', error.message);
        console.error('stack:', error.stack);
        console.error('code:', error.code);
        console.error(
            'response:',
            error.response?.data
        );
        console.error(
            '===================================='
        );

        return res.status(502).json({
            error: 'Unable to authenticate with backend'
        });
    }
};


// --------------------------------------------------
// Backend Proxy
// --------------------------------------------------

if (BACKEND_URL) {

    const apiProxy = createProxyMiddleware({
        target: BACKEND_URL,
        changeOrigin: true,
        secure: true,
        pathFilter: ['/api/**', '/uploads/**'],
        // Strip /api prefix so /api/auth/login -> /auth/login on backend
        pathRewrite: {
            '^/api': '',
        },

        on: {
            error: (error, req, res) => {

                console.error(
                    'Backend proxy error:',
                    error.message
                );

                if (!res.headersSent) {
                    res.status(502).json({
                        error: 'Backend unavailable'
                    });
                }
            }
        }
    });

    // Proxy EVERYTHING beginning with /api
    // Mount on '/' so Express does NOT strip the /api prefix
    app.use(
        addIdentityToken,
        apiProxy
    );

} else {

    console.error(
        'ERROR: BACKEND_URL environment variable is not set!'
    );
}


// --------------------------------------------------
// Serve React static files
// --------------------------------------------------

app.use(
    express.static(
        path.join(__dirname, 'dist')
    )
);


// --------------------------------------------------
// React SPA fallback
// --------------------------------------------------

app.get('*', (req, res) => {

    res.sendFile(
        path.join(
            __dirname,
            'dist',
            'index.html'
        )
    );

});


// --------------------------------------------------
// Start server
// --------------------------------------------------

app.listen(
    PORT,
    '0.0.0.0',
    () => {
        console.log(
            `Frontend server listening on port ${PORT}`
        );
    }
);
