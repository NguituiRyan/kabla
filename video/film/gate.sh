#!/bin/sh
# Waits until the shared laptop has at least 1.5 GB of memory free, then runs the command.
while :; do free=$(powershell -NoProfile -Command "[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)"); [ "$free" -ge "${NEED:-1500}" ] && break; sleep 10; done
echo "free ${free} MB"; exec "$@"
