"""Node.js error codes from the official docs (nodejs/node doc/api/errors.md, MIT).

Three groups, each becoming one page:
- Node.js error codes (ERR_*), from "## Node.js error codes" up to the legacy list
- Common system errors (ECONNREFUSED, ENOENT, ...), from "### Common system errors"
- OpenSSL certificate errors (CERT_HAS_EXPIRED, ...), from "## OpenSSL Error Codes"

The docs say what a code means. The fixes are ours: hand-written for the codes
people actually search for, and a family-level fix for the rest.
"""

from __future__ import annotations

import re

SOURCE_URL = "https://raw.githubusercontent.com/nodejs/node/main/doc/api/errors.md"


def md_to_text(md: str) -> str:
    """Markdown fragment to plain text: links to their text, no HTML, no emphasis marks."""
    text = re.sub(r"<!--.*?-->", "", md, flags=re.S)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\[([^\]]+)\]\[[^\]]*\]", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"(?<![\w`])_([^_`]+)_(?![\w`])", r"\1", text)
    text = text.replace("`", "")
    return " ".join(text.split())


def paragraphs(body: str) -> list[str]:
    body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    body = re.sub(r"```.*?```", "", body, flags=re.S)
    out = []
    for block in re.split(r"\n\s*\n", body):
        block = block.strip()
        if not block or block.startswith(("<a id", "|", "#", ">")):
            continue
        text = md_to_text(block)
        if len(text) > 8:
            out.append(text)
    return out


def section(md: str, start: str, end: str | None) -> str:
    i = md.find(start)
    if i < 0:
        return ""
    j = md.find(end, i + len(start)) if end else -1
    return md[i + len(start) : j if j > 0 else len(md)]


def split_entries(text: str, level: str) -> list[tuple[str, str]]:
    pattern = re.compile(rf"^{level} `([A-Z0-9_]+)`\s*$", re.M)
    hits = list(pattern.finditer(text))
    return [(h.group(1), text[h.end() : hits[k + 1].start() if k + 1 < len(hits) else len(text)]) for k, h in enumerate(hits)]


# (prefix, area label, fix)
FAMILIES: list[tuple[str, str, str]] = [
    ("ERR_HTTP2_", "HTTP/2", "Check the order of operations on the HTTP/2 session and stream: send headers once, don't write after the stream ends or is closed, and listen for 'error' on both the session and every stream."),
    ("ERR_HTTP_", "HTTP", "Make sure each response is sent exactly once. Set status and headers before the first write, return right after res.end() or res.send(), and check that no other code path (a second callback, a promise and a callback, an error handler) also responds."),
    ("ERR_TLS_", "TLS", "Check what the server actually presents with openssl s_client -connect host:443 -servername host. Hostname, certificate chain, expiry and protocol version must all match what the client expects."),
    ("ERR_OSSL_", "OpenSSL", "Check the algorithm and key format against the OpenSSL version Node.js was built with (node -p process.versions.openssl). Older hashes and ciphers are disabled in OpenSSL 3."),
    ("ERR_CRYPTO_", "crypto", "Check the algorithm name, key type, key length and encoding. Pass keys as KeyObject or valid PEM/DER, and confirm the algorithm is listed by crypto.getHashes() or crypto.getCiphers() on your Node.js version."),
    ("ERR_STREAM_", "streams", "Don't write after end() or destroy(), attach an 'error' listener to every stream, and prefer stream.pipeline() or the promise version in node:stream/promises, which cleans up all streams and reports the first error."),
    ("ERR_INVALID_ARG", "argument validation", "Log the value and typeof right before the call. Node.js validates arguments strictly: convert strings to numbers, pass a Buffer, string or TypedArray where one is expected, and check the function signature for your Node.js version."),
    ("ERR_OUT_OF_RANGE", "argument validation", "Log the value before the call and clamp or validate it. Numeric options such as ports, offsets, lengths and timeouts each have a documented range."),
    ("ERR_MISSING_", "argument validation", "Pass every required argument or option. Check for an undefined variable or a misspelled option name in the call."),
    ("ERR_REQUIRE_", "module loading", "Check whether the package is ES modules or CommonJS (its package.json \"type\" and file extensions). Load ESM-only packages with import or await import(), or install the last CommonJS version of the package."),
    ("ERR_MODULE_", "ES module loading", "Check the import path: relative imports in ES modules need the full file name including the extension, and the package must be installed in a node_modules folder Node.js can see from the importing file."),
    ("ERR_IMPORT_", "ES module loading", "Match the import to the file type. JSON imports need with { type: 'json' }, and only types Node.js supports can be imported."),
    ("ERR_PACKAGE_", "package.json", "Look at the package's package.json \"exports\" and \"imports\" fields. Import only paths the package exports, or upgrade or downgrade to a version that exports what you need."),
    ("ERR_UNKNOWN_FILE_EXTENSION", "module loading", "Run TypeScript through a loader or compile it first, or rename the file to .js, .mjs or .cjs to match its module type."),
    ("ERR_UNSUPPORTED_", "unsupported feature", "The feature or input isn't supported in this context or Node.js version. Check node -v against the docs, and use the supported alternative the message names."),
    ("ERR_WORKER_", "worker threads", "Check what crosses into the worker: the worker path must be absolute or a file URL, and only structured-cloneable values can be passed with postMessage or workerData."),
    ("ERR_CHILD_PROCESS_", "child processes", "Check the command, arguments and options passed to spawn, exec or fork, and that output stays within maxBuffer."),
    ("ERR_SOCKET_", "sockets", "Check the socket's state and address: a closed socket can't be reused, and the port and address must be valid and free."),
    ("ERR_FS_", "file system", "Check the path, its size and type, and that the process has permission. Use fs.stat() first to see what is actually there."),
    ("ERR_BUFFER_", "Buffer", "Check the buffer size and the offsets you pass. Very large buffers can exceed buffer.constants.MAX_LENGTH."),
    ("ERR_VM_", "vm", "Check the module or script you pass to the vm API, and that each module is linked and evaluated in order."),
    ("ERR_INSPECTOR_", "inspector", "Check that the inspector session is connected and not already active, and that the process was started with inspection enabled where needed."),
    ("ERR_TEST_", "test runner", "Check the test file and options passed to node --test. Run one file directly to see the full stack."),
    ("ERR_SQLITE_", "node:sqlite", "Check the SQL statement, its parameters and the database state. Run the statement in the sqlite3 shell to see SQLite's own message."),
    ("ERR_QUIC_", "QUIC", "QUIC is experimental. Check the endpoint and session state and your Node.js version."),
    ("ERR_PARSE_ARGS_", "util.parseArgs", "Check the options config you pass to util.parseArgs() and the actual command-line arguments. Set strict: false to allow unknown options."),
    ("ERR_ASYNC_", "async hooks", "Check what you pass to AsyncHooks and AsyncResource. Most apps should use AsyncLocalStorage instead."),
]
DEFAULT_FAMILY = ("", "the Node.js runtime", "Read the stack trace to find the API call that threw, then check that API's docs for your Node.js version (node -v). Many error codes appear or change between major versions.")

SYSTEM_FIXES = {
    "EACCES": ("The process doesn't have permission for the file, directory or port. Binding to ports below 1024 needs root on Linux, and files created by another user or by sudo are a common cause.", "Check ownership with ls -l and fix it with chown or chmod, rather than running Node.js as root. For ports below 1024, use a higher port behind a reverse proxy. For global npm installs, set an npm prefix in your home directory."),
    "EADDRINUSE": ("Another process, often an earlier copy of your own server, is already listening on that port.", "Find and stop it (lsof -i :3000 on macOS and Linux, netstat -ano | findstr :3000 on Windows), or listen on another port. Use process.env.PORT so the port is easy to change."),
    "ECONNREFUSED": ("Nothing is listening at the address and port you connected to, or a firewall rejected the connection. Common causes: the service isn't running, the port is wrong, or localhost resolves to IPv6 (::1) while the server listens on IPv4 only.", "Check that the service is running and listening (curl -v host:port). Connect to 127.0.0.1 instead of localhost if the server only listens on IPv4. In Docker, use the service name, not localhost."),
    "ECONNRESET": ("The other side closed the connection abruptly, usually because of a server timeout, a crash, a proxy or load-balancer idle timeout, or reusing a keep-alive socket the server already closed.", "Retry idempotent requests with backoff, set your client keep-alive timeout below the server's, and handle 'error' on sockets and requests so one reset doesn't crash the process."),
    "EEXIST": ("The operation needed the path not to exist, but a file or directory is already there.", "Use fs.mkdir(path, { recursive: true }), which succeeds if the folder exists, or check first and handle the existing file."),
    "EISDIR": ("The code expected a file but the path points to a directory.", "Check the path, often a missing file name at the end. Use fs.stat(path).isDirectory() to branch."),
    "EMFILE": ("The process opened more files or sockets at once than the OS allows.", "Limit concurrency (for example with a queue), close files and streams when done, use graceful-fs, or raise the limit with ulimit -n."),
    "ENOENT": ("The file or directory in the path doesn't exist. Often the path is relative to the current working directory, not to your script.", "Build paths from the script's location with path.join(__dirname, ...) or new URL('./file', import.meta.url), and log the full path you're opening. For spawn ENOENT, the command isn't installed or not on PATH."),
    "ENOTDIR": ("Part of the path that should be a directory is a file.", "Check each segment of the path. A file with the same name as an expected folder is a common cause."),
    "ENOTEMPTY": ("The directory still has files in it, so it can't be removed or replaced.", "Use fs.rm(path, { recursive: true, force: true }) to remove it with its contents."),
    "ENOTFOUND": ("DNS lookup failed: the hostname doesn't resolve.", "Check the hostname for typos and that it has no protocol or path in it (use example.com, not https://example.com). Check your network and DNS, and in Docker the service name."),
    "EPERM": ("The OS refused the operation itself, not just file permissions. On Windows this is often a file locked by another program or antivirus.", "Close programs holding the file, retry after a short delay on Windows, and check the operation is allowed for your user."),
    "EPIPE": ("You wrote to a pipe or socket whose other end is closed.", "Stop writing when the reader goes away: listen for 'close' and 'error', and use stream.pipeline() so writes stop cleanly."),
    "ETIMEDOUT": ("A connect or read took longer than the timeout and the OS gave up, usually because the host is unreachable or a firewall silently drops packets.", "Check the host is reachable from where the code runs (curl -v), check firewalls and security groups, and set an explicit timeout with a retry."),
}

CODE_FIXES = {
    "ERR_REQUIRE_ESM": ("You called require() on a package or file that is ES-module only. Many popular packages (node-fetch 3, chalk 5, nanoid 4 and others) went ESM-only in a major version.", "Switch your project to ES modules (\"type\": \"module\" and import), load it with await import('pkg') from CommonJS, upgrade to Node.js 22.12+ where require() can load most ES modules, or pin the package's last CommonJS version."),
    "ERR_MODULE_NOT_FOUND": ("An import points at a file or package Node.js can't find. In ES modules, relative imports must include the file extension.", "Add the extension (import './util.js', not './util'), check the path's case, and check the package is installed in node_modules. TypeScript users: set moduleResolution to NodeNext and write .js in imports."),
    "ERR_UNKNOWN_FILE_EXTENSION": ("Node.js doesn't know how to load the file type, usually .ts in a project with \"type\": \"module\".", "Run TypeScript with tsx or node --experimental-strip-types (built in from Node.js 22.6, on by default in 23.6+), or compile to .js first."),
    "ERR_PACKAGE_PATH_NOT_EXPORTED": ("The package's \"exports\" field doesn't expose the subpath you imported.", "Import only documented entry points of the package, or install a version that exports that path. Deep imports like pkg/lib/file usually break when a package adds \"exports\"."),
    "ERR_UNSUPPORTED_DIR_IMPORT": ("ES modules can't import a directory and fall back to its index.js the way CommonJS does.", "Import the file explicitly: import './lib/index.js'."),
    "ERR_IMPORT_ATTRIBUTE_MISSING": ("JSON (and some other types) must be imported with an import attribute.", "Write import data from './data.json' with { type: 'json' }, or read and JSON.parse the file."),
    "ERR_INVALID_ARG_TYPE": ("A Node.js API got a value of the wrong type, very often undefined from a missing environment variable or a misspelled property.", "Log the value and its type just before the call. Check environment variables are set, and convert values to the type the API expects."),
    "ERR_HTTP_HEADERS_SENT": ("Your code tried to set headers or send a response after the response had already started. In Express this is the classic \"Cannot set headers after they are sent to the client\".", "Return immediately after res.send(), res.json() or res.end(), and check that middleware and error handlers don't respond twice, for example once in a callback and again in a catch."),
    "ERR_STREAM_PREMATURE_CLOSE": ("A stream closed before it finished, typically because the client disconnected or another stream in a pipeline failed.", "Use stream.pipeline() and handle its error. For HTTP, treat client disconnects as normal and stop work when req emits 'close'."),
    "ERR_STREAM_WRITE_AFTER_END": ("Something wrote to a stream after end() was called.", "Find the second write: often a response ended in one branch and written again in a callback. Return after end()."),
    "ERR_INVALID_URL": ("new URL() or an API that takes a URL got a string that isn't a valid absolute URL.", "Include the protocol (https://), pass a base for relative URLs (new URL(path, base)), and check environment variables that hold URLs are set."),
    "ERR_UNHANDLED_REJECTION": ("A promise was rejected and nothing caught it. Since Node.js 15 this crashes the process by default.", "Add await with try/catch or .catch() to the promise, and add a process.on('unhandledRejection') logger to find the source."),
    "ERR_UNSUPPORTED_ESM_URL_SCHEME": ("An import used a path Node.js can't treat as a URL. On Windows, absolute paths like C:\\app\\file.js must be file URLs.", "Convert paths with pathToFileURL(path).href from node:url before passing them to import()."),
    "ERR_REQUIRE_ASYNC_MODULE": ("require() loaded an ES module that uses top-level await, which require() can't wait for.", "Load that module with import() instead, or remove top-level await from it."),
    "ERR_INVALID_PACKAGE_CONFIG": ("A package.json that Node.js read is invalid JSON or has invalid fields.", "Validate the package.json named in the message (a trailing comma is the usual cause) and its exports field."),
}

TLS_FIXES = {
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY": ("Node.js can't find the certificate authority that signed the server's certificate. Very common behind corporate proxies that re-sign HTTPS traffic.", "Add your organisation's root CA with NODE_EXTRA_CA_CERTS=/path/to/ca.pem, or on Node.js 22.15+ use node --use-system-ca. Never set NODE_TLS_REJECT_UNAUTHORIZED=0 in production."),
    "SELF_SIGNED_CERT_IN_CHAIN": ("A certificate in the server's chain is self-signed and not trusted, usually a proxy or an internal CA.", "Trust that CA with NODE_EXTRA_CA_CERTS, or pass it in the ca option of the request. Don't turn certificate checking off."),
    "DEPTH_ZERO_SELF_SIGNED_CERT": ("The server uses a self-signed certificate, common in local development and internal services.", "Pass the certificate in the ca option for that connection, or use a locally trusted certificate (for example with mkcert)."),
    "CERT_HAS_EXPIRED": ("The server's certificate, or one in its chain, is past its expiry date. A wrong system clock gives the same error.", "Renew the certificate on the server, check the client machine's date and time, and update Node.js if an old root certificate in its bundle expired."),
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE": ("The server didn't send its intermediate certificates, so the chain can't be completed.", "Fix the server to send the full chain (fullchain.pem rather than cert.pem). As a client-side stopgap, add the intermediate with NODE_EXTRA_CA_CERTS."),
}


def family_for(code: str) -> tuple[str, str, str]:
    for fam in FAMILIES:
        if code.startswith(fam[0]):
            return fam
    return DEFAULT_FAMILY


def slug_for(code: str) -> str:
    return code.lower().replace("_", "-")


def parse_node_errors(md: str) -> list[dict]:
    out: list[dict] = []

    for code, body in split_entries(section(md, "## Node.js error codes", "## Legacy Node.js error codes"), "###"):
        paras = paragraphs(body)
        curated = code in CODE_FIXES
        # A one-line doc entry with no fix of ours makes a thin page: leave it out
        if not paras or (not curated and len(" ".join(paras)) < 45):
            continue
        prefix, area, fix = family_for(code)
        fallback = " ".join(paras[1:3]) or f"Node.js raises this from its {area} code when the condition above is met. The stack trace shows which call triggered it."
        cause, fix = CODE_FIXES.get(code, (fallback, fix))
        deprecated = bool(re.search(r"Stability: 0 - Deprecated", body))
        out.append({"code": code, "slug": slug_for(code), "group": "node", "area": area, "summary": paras[0], "details": paras[1:4], "cause": cause, "fix": fix, "family": prefix, "curated": curated, "deprecated": deprecated})

    system = section(md, "### Common system errors", "\n## ")
    for m in re.finditer(r"^\* `([A-Z]+)` \(([^)]+)\): (.+?)(?=^\* `|\Z)", system, flags=re.M | re.S):
        code, name, desc = m.group(1), m.group(2), md_to_text(m.group(3))
        cause, fix = SYSTEM_FIXES.get(code, (desc, DEFAULT_FAMILY[2]))
        out.append({"code": code, "slug": slug_for(code), "group": "system", "area": name, "summary": desc, "details": [], "cause": cause, "fix": fix, "family": "E", "curated": code in SYSTEM_FIXES, "deprecated": False})

    tls_default = next(f for f in FAMILIES if f[0] == "ERR_TLS_")[2]
    for code, body in split_entries(section(md, "## OpenSSL Error Codes", None), "####"):
        paras = paragraphs(body)
        if not paras:
            continue
        cause, fix = TLS_FIXES.get(code, (paras[0], tls_default))
        out.append({"code": code, "slug": slug_for(code), "group": "tls", "area": "TLS certificates", "summary": paras[0], "details": paras[1:3], "cause": cause, "fix": fix, "family": "TLS", "curated": code in TLS_FIXES, "deprecated": False})

    seen: set[str] = set()
    unique = []
    for e in out:
        if e["slug"] not in seen:
            seen.add(e["slug"])
            unique.append(e)
    return unique
