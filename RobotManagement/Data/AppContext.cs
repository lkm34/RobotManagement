using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using RobotManagement.Models;

namespace RobotManagement.Data;

// IdentityDbContext adds the AspNet* user/role tables; base.OnModelCreating below configures them.
public class AppDbContext : IdentityDbContext<IdentityUser>
{
    public AppDbContext(DbContextOptions<AppDbContext> options)
        : base(options)
    {
    }

    public DbSet<Robot> Robots => Set<Robot>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Robot>()
            .Property(r => r.ModelType)
            .HasConversion<string>()
            .HasMaxLength(1)
            .HasDefaultValue(RobotModelType.A);
    }
}
