#!/usr/bin/env bash
# Builds the iPod engine for the x86_64 emulator, slim (today's project) or full (the project before ca3d2f9c), to compare them.
set -euo pipefail
KIND=$1; REPO=/mnt/c/FLACie/ipodsync; NDK=$HOME/ipodtc/android-ndk-r27c; TC=$NDK/toolchains/llvm/prebuilt/linux-x86_64; DOTNET=$HOME/.dotnet/dotnet
export PATH="$TC/bin:$PATH" DOTNET_CLI_TELEMETRY_OPTOUT=1
WORK=$HOME/engine-x64-$KIND; rm -rf $WORK; mkdir -p $WORK
cp -r $REPO/src/IpodSync.Core $REPO/src/IpodSync.Engine $WORK/
find $WORK -type d \( -name bin -o -name obj \) -prune -exec rm -rf {} +
[ "$KIND" = full ] && cp /mnt/c/wt/engine-test/full.csproj $WORK/IpodSync.Engine/IpodSync.Engine.csproj
L=$TC/sysroot/usr/lib/x86_64-linux-android
# the linker's way to Android's x86_64 libraries (the same for both builds: it changes nothing that is kept or left out)
sed -i "s#</Project>#<ItemGroup><LinkerArg Include=\"-B$L/30\" /><LinkerArg Include=\"-L$L/30\" /><LinkerArg Include=\"-L$L\" /></ItemGroup></Project>#" $WORK/IpodSync.Engine/IpodSync.Engine.csproj
cd $WORK/IpodSync.Engine
$DOTNET publish -c Release -r linux-bionic-x64 -p:DisableUnsupportedError=true -p:PublishAotUsingRuntimePack=true \
  -p:CppCompilerAndLinker=x86_64-linux-android30-clang -p:ObjCopyName=llvm-objcopy -p:SysRoot="$TC/sysroot" -o $WORK/out -v q 2>&1 | grep -E "error|warn.*IL" | head -5 || true
$TC/bin/llvm-strip --strip-unneeded $WORK/out/ipodsync.so
cp $WORK/out/ipodsync.so /mnt/c/wt/engine-test/x64-$KIND.so; ls -la /mnt/c/wt/engine-test/x64-$KIND.so
