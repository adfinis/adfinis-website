"use client"

import Triangle from "./triangle"
import Slant from "./slant"
import clsx from "clsx"
import React from "react"
import { colors } from "@/lib/colors"
import { useNavContext } from "./nav-bar/nav-context"

type HeroProps = {
  color: keyof typeof colors
  imageUrl?: string
  children: React.ReactNode
  /**
   * @info when a logoUrl is passed, the triangle will turn always black with the logo on top.
   */
  logoUrl?: string
}

const Hero: React.FC<HeroProps> = ({ imageUrl, children, color, logoUrl }) => {
  const { navActive } = useNavContext()
  return (
    <div
      className={clsx([
        "relative flex flex-col min-h-[600px] lg:min-h-[750px] 2xl:min-h-[800px] 3xl:min-h-[900px] overflow-hidden",
      ])}
    >
      {imageUrl && (
        <img
          src={imageUrl}
          alt="Hero Image"
          width={1920}
          height={1080}
          className={clsx([
            "absolute inset-0 object-cover object-center z-0 h-full w-full",
          ])}
          fetchPriority="high"
        />
      )}
      {
        navActive && <div className="absolute inset-0 backdrop-blur-xs z-10" /> // blur everything behind when nav is active
      }

      <div
        className={clsx([
          "absolute inset-0",
          "transition-all duration-150 bg-linear-to-r rtl:bg-linear-to-l from-stone/65 to-stone/10",
          { "bg-stone/80 z-10": navActive }, // darkens elements behind as overlay when nav active
        ])}
      />
      <Triangle
        color={logoUrl ? "stone" : color}
        className="w-[50vw] h-auto absolute end-0 bottom-0 z-10 rtl:-scale-x-100"
        fill={logoUrl ? true : undefined}
      />
      {logoUrl && (
        <div className="w-[50vw] h-max absolute end-0 bottom-0 block">
          <Triangle
            color="neutral"
            className="w-[50vw] h-auto pointer-events-none rtl:-scale-x-100"
          />
          {/* Logo files fill the whole triangle with the logo at their right end. In RTL they shift left instead of flipping. */}
          <img
            loading="lazy"
            src={logoUrl}
            alt=""
            aria-hidden="true"
            width={150}
            height={100}
            className="hidden md:block absolute top-0 right-0 rtl:right-[62%] bottom-0 w-auto h-full z-10"
          />
        </div>
      )}

      <section
        className="relative container px-4 mt-28 lg:mt-44"
        data-scheme="dark"
      >
        <div className="w-full lg:w-1/2">
          <div className="inline-grid gap-8 py-24 lg:py-16 items-center place-items-start">
            {children}
          </div>
        </div>
      </section>
      <Slant
        color="white"
        className="relative z-20 mt-auto -mb-px rtl:-scale-x-100"
      />
    </div>
  )
}

export default Hero
